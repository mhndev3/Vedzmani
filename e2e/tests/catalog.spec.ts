import { expect, test, type Page } from "./fixtures";

const cards = (page: Page) => page.locator('a[href^="/fa/products/e2e-"]');
const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const captureBrowserDiagnostics = (page: Page) => {
  const diagnostics: string[] = [];
  page.on("requestfailed", (request) => {
    if (request.url().includes("/fa/products")) {
      diagnostics.push("requestfailed " + request.url() + " " + (request.failure()?.errorText ?? ""));
    }
  });
  page.on("response", (response) => {
    if (response.url().includes("/fa/products") && response.status() >= 400) {
      diagnostics.push("response " + response.status() + " " + response.url());
    }
  });
  page.on("pageerror", (error) => diagnostics.push("pageerror " + error.message));
  page.on("console", (message) => {
    if (message.type() === "error") diagnostics.push("console " + message.text());
  });
  return diagnostics;
};

test.describe("کاتالوگ دسکتاپ", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("همه محصولات منتشرشده با صفحه‌بندی نمایش داده می‌شوند", async ({ page }) => {
    await page.goto("/fa/products");
    await expect(page.getByRole("heading", { level: 1, name: "همه محصولات" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "۳۰ محصول" })).toBeVisible();
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByText("صفحه ۱ از ۲")).toBeVisible();
  });

  test("هر محصول یک کارت دارد و انتخاب رنگ گالری همان کارت را عوض می‌کند", async ({ page }) => {
    await page.goto("/fa/products?search=E2E-HOODIE-01");
    const blackCard = page.locator('a[href="/fa/products/e2e-hoodie-01/black"]');
    await expect(blackCard).toBeVisible();
    await expect(blackCard.getByRole("img")).toHaveAttribute("alt", "Hoodie 01 Black front");
    const card = blackCard.locator("xpath=ancestor::li[1]");
    await expect(card.getByRole("button", { name: "Black" })).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByRole("button", { name: "White" })).toHaveAttribute("aria-pressed", "false");
    await card.getByRole("button", { name: "White" }).click();
    const whiteCard = page.locator('a[href="/fa/products/e2e-hoodie-01/white"]');
    await expect(whiteCard).toBeVisible();
    await expect(whiteCard.getByRole("img")).toHaveAttribute("alt", "Hoodie 01 White front");
    // The card link href changes with the selected color, so re-anchor the card
    // from the updated link instead of retaining a locator tied to the old URL.
    const selectedCard = whiteCard.locator("xpath=ancestor::li[1]");
    await expect(selectedCard.getByRole("button", { name: "White" })).toHaveAttribute("aria-pressed", "true");
    await expect(selectedCard.getByRole("button", { name: "Black" })).toHaveAttribute("aria-pressed", "false");
    await expect(selectedCard).toContainText("White");
    await expect(selectedCard).toContainText("ناموجود");
  });

  test("فیلتر دسکتاپ به‌صورت سایدبار ثابت می‌ماند، حتی پس از ناوبری فیلتر", async ({ page }) => {
    await page.goto("/fa/products");
    const sidebar = page.locator('div[aria-label="فیلترها"]');
    await expect(sidebar).toBeVisible();
    await expect(page.locator('dialog[aria-label="فیلترها"]')).toBeHidden();

    await page.goto("/fa/products?category=hoodies&filters_open=1");
    await expect(sidebar).toBeVisible();
    await expect(page.locator('dialog[aria-label="فیلترها"]')).toBeHidden();
    await expect(page.getByRole("checkbox", { name: "هودی" })).toBeChecked();
  });

  test("منوی کشویی دسته‌بندی دسکتاپ به صفحه همان دسته می‌رود", async ({ page }) => {
    await page.goto("/fa");
    const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
    await nav.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
    await nav.getByRole("link", { name: "هودی" }).click();
    await expect(page).toHaveURL(/\/fa\/categories\/hoodies$/);
    await expect(page.getByRole("heading", { level: 1, name: "هودی" })).toBeVisible();
  });
  test("دسته‌بندی بافت از منوی دسکتاپ قابل دسترسی است", async ({ page }) => {
    await page.goto("/fa");
    const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
    await nav.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
    await nav.getByRole("link", { name: "بافت" }).click();
    await expect(page).toHaveURL(/\/fa\/categories\/knitwear$/);
    await expect(page.getByRole("heading", { level: 1, name: "بافت" })).toBeVisible();
  });

  test("جست‌وجو با کد عددی کارت رنگ از آیکون هدر انجام می‌شود", async ({ page }) => {
    await page.goto("/fa/products?search=Hoodie%2007");
    const blackCard = page.locator('a[href="/fa/products/e2e-hoodie-07/black"]');
    await expect(blackCard).toBeVisible();
    await expect(blackCard).not.toContainText("کد محصول:");
    const detailResponse = await page.request.get("/api/catalog/products/e2e-hoodie-07/");
    expect(detailResponse.ok()).toBe(true);
    const productDetail = await detailResponse.json();
    const blackVariant = productDetail.colors.find((color: { slug: string }) => color.slug === "black");
    const numericCode = blackVariant?.product_code;
    expect(numericCode).toMatch(/^\d+$/);

    await page.getByRole("button", { name: "جستجوی محصولات" }).click();
    const input = page.getByRole("searchbox", { name: "جستجوی نام یا کد محصول" });
    await input.fill(numericCode!);
    const result = page.locator("#navbar-search-results").getByRole("button", { name: new RegExp(`کد: ${numericCode}`) }).first();
    await expect(result).toContainText("Hoodie 07");
    await input.press("Enter");
    await expect(page).toHaveURL(new RegExp(`search=${numericCode}`));
    await expect(cards(page)).toHaveCount(1);
  });

  test("انتخاب نتیجه جست‌وجو و سابقه جست‌وجو کار می‌کند", async ({ page }) => {
    await page.goto("/fa");
    await page.getByRole("button", { name: "جستجوی محصولات" }).click();
    const input = page.getByRole("searchbox", { name: "جستجوی نام یا کد محصول" });
    await input.fill("Hoodie 07");
    const result = page.locator("#navbar-search-results").getByRole("button", { name: /Hoodie 07/ }).first();
    await expect(result).toBeVisible();
    await result.click();
    await expect(page).toHaveURL(/\/fa\/products\/e2e-hoodie-07\/black$/);
    await page.getByRole("button", { name: "جستجوی محصولات" }).click();
    await expect(page.getByText("جستجوهای اخیر")).toBeVisible();
    await expect(page.getByRole("button", { name: "Hoodie 07" })).toBeVisible();
  });

  test("دسته‌بندی و فیلتر موجودی نتایج را محدود می‌کنند", async ({ page }) => {
    await page.goto("/fa");
    await page.getByRole("button", { name: "باز کردن منو" }).click();
    const menu = page.getByRole("dialog");
    await menu.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
    await menu.getByRole("link", { name: "تی شرت" }).click();
    await expect(page).toHaveURL(/\/fa\/categories\/t-shirts$/);
    await expect(page.getByRole("heading", { level: 1, name: "تی شرت" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "۱۵ محصول" })).toBeVisible();

    await page.goto("/fa/products?category=hoodies");
    await page.getByRole("checkbox", { name: "فقط کالاهای موجود" }).check();
    await page.getByRole("button", { name: /اعمال فیلترها/ }).click();
    await expect(page).toHaveURL(/in_stock=true/);
    await expect(page.getByRole("heading", { level: 2, name: "۱۴ محصول" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "هودی" })).toBeChecked();
  });



  test("انتخاب دسته‌بندی فقط جزئیات فیلتر را باز می‌کند و نتایج با اعمال فیلتر تغییر می‌کنند", async ({ page }) => {
    await page.goto("/fa/products");
    await page.getByRole("checkbox", { name: "هودی" }).check();
    await expect(page).toHaveURL(/draft_category=hoodies/);
    await expect(page).toHaveURL(/filter_preview=1/);
    await expect(page.getByRole("heading", { level: 2, name: "۳۰ محصول" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "هودی" })).toBeChecked();
    await expect(page.getByRole("group", { name: "کالکشن" })).toContainText("Winter");
    await expect(page.getByRole("group", { name: "رنگ", exact: true })).toContainText("Black");
    await expect(page.getByRole("group", { name: "سایز" })).toContainText("M");
    await expect(page.getByRole("button", { name: "اعمال فیلترها (۱۵)" })).toBeVisible();

    const browserDiagnostics = captureBrowserDiagnostics(page);
    await page.getByRole("button", { name: /اعمال فیلترها/ }).click();
    await expect(page).toHaveURL(/category=hoodies/);
    await expect(page).not.toHaveURL(/draft_category=/);
    await expect(page).not.toHaveURL(/filter_preview=1/);
    await expect(cards(page)).toHaveCount(15, { timeout: 3000 }).catch(() => undefined);
    const renderedPageState = await page.locator("body").evaluate((body) => ({
      url: window.location.href,
      text: body.innerText.slice(0, 3000),
      grids: Array.from(body.querySelectorAll("ul")).map((list) => ({
        className: list.className,
        links: list.querySelectorAll("a").length,
      })),
      alerts: Array.from(body.querySelectorAll('[role="alert"]')).map((alert) => alert.textContent),
    }));
    const renderedCardHrefs = await cards(page).evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href")));
    expect(renderedCardHrefs, "Rendered catalog state after applying hoodies: " + JSON.stringify({ ...renderedPageState, browserDiagnostics })).toHaveLength(15);
    expect(renderedCardHrefs.filter((href) => href?.includes("/e2e-hoodie-")), "Unexpected rendered catalog cards: " + JSON.stringify(renderedCardHrefs)).toHaveLength(15);
    expect(renderedCardHrefs.filter((href) => href?.includes("/e2e-tee-")), "T-shirt cards leaked into hoodie results: " + JSON.stringify(renderedCardHrefs)).toHaveLength(0);
  });

  test("پاک کردن همه فیلترها تمام وضعیت URL و فرم را پاک می‌کند", async ({ page }) => {
    await page.goto("/fa/products?search=Hoodie&category=hoodies&color=black&size=m&min_price=1000&max_price=50000&in_stock=true&sort=price_asc");
    await expect(page.getByRole("checkbox", { name: "هودی" })).toBeChecked();
    await page.getByRole("link", { name: "حذف همه فیلترها" }).click();
    await expect(page).toHaveURL(/\/fa\/products\?filters_open=1$/);
    await expect(page.getByRole("checkbox", { name: "هودی" })).not.toBeChecked();
    await expect(page.getByRole("link", { name: "ارزان‌ترین" })).not.toHaveAttribute("aria-current", "true");
  });

  test("فیلتر بازه قیمت در سمت سرور اعمال می‌شود", async ({ page }) => {
    await page.goto("/fa/products?category=hoodies&min_price=14000&max_price=15500");
    const sidebar = page.locator('div[aria-label="فیلترها"]');
    await expect(sidebar.getByLabel("حداقل قیمت")).toHaveValue("14000");
    await expect(sidebar.getByTestId("price-range-control").locator('input[type="range"]')).toHaveCount(2);
    await expect(cards(page)).toHaveCount(2);
  });

  test("مرتب‌سازی با لینک‌ها اعمال می‌شود", async ({ page }) => {
    await page.goto("/fa/products");
    await expect(page.getByRole("link", { name: "نام (الف تا ی)" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "نام (ی تا الف)" })).toHaveCount(0);
    await page.getByRole("link", { name: "ارزان‌ترین" }).click();
    await expect(page).toHaveURL(/sort=price_asc/);
    await expect(cards(page).first().getByRole("heading")).toHaveText("Tee 01");
    await page.getByRole("link", { name: "گران‌ترین" }).click();
    await expect(page).toHaveURL(/sort=price_desc/);
    await expect(cards(page).first().getByRole("heading")).toHaveText("Hoodie 15");
    await expect(page.getByRole("link", { name: "گران‌ترین" })).toHaveAttribute("aria-current", "true");
  });

  test("صفحه‌بندی وضعیت فیلتر را حفظ می‌کند", async ({ page }) => {
    await page.goto("/fa/products?sort=price_asc");
    await expect(page.getByText("صفحه ۱ از ۲")).toBeVisible();
    await page.getByRole("link", { name: "بعدی" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page).toHaveURL(/sort=price_asc/);
    await expect(page.getByText("صفحه ۲ از ۲")).toBeVisible();
    await expect(cards(page)).toHaveCount(6);
    await page.goBack();
    await expect(page.getByText("صفحه ۱ از ۲")).toBeVisible();
  });

  test("صفحه خارج از محدوده به صفحه اول برمی‌گردد", async ({ page }) => {
    await page.goto("/fa/products?page=99");
    await expect(page).toHaveURL(/\/fa\/products$/);
    await expect(cards(page)).toHaveCount(24);
  });

  test("جست‌وجوی بدون نتیجه راه پاک‌کردن فیلتر را نمایش می‌دهد", async ({ page }) => {
    await page.goto("/fa/products?search=zzzznothing");
    await expect(page.getByText("محصولی پیدا نشد")).toBeVisible();
    await page.getByRole("link", { name: "پاک کردن جستجو و فیلترها" }).click();
    await expect(page).toHaveURL(/\/fa\/products$/);
    await expect(page.getByRole("heading", { level: 2, name: "۳۰ محصول" })).toBeVisible();
  });

  test("صفحه محصول، رنگ و موجودی سایزها را نشان می‌دهد", async ({ page }) => {
    await page.goto("/fa/products/e2e-hoodie-01");
    await expect(page.getByRole("heading", { level: 1, name: "Hoodie 01" })).toBeVisible();
    await expect(page.getByText("Fixture Hoodie number 1.")).toBeVisible();
    await expect(page.getByText("موجود", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("M : 5")).toBeVisible();
    await expect(page.getByText(/تومان/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "افزودن به سبد خرید" })).toBeEnabled();
    await expect(page.getByRole("radio", { name: "M" })).toBeEnabled();

    await page.locator("label").filter({ has: page.getByRole("radio", { name: "M" }) }).click();
    const mTable = page.getByRole("table", { name: "اندازه‌های سایز M" });
    await expect(mTable).toBeVisible();
    await expect(mTable).toContainText("56 سانتی‌متر");
    await expect(mTable).toContainText("64 سانتی‌متر");
    await expect(page.getByText("توضیح اختصاصی رنگ مشکی و سایز M", { exact: true })).toBeVisible();
    await page.locator("label").filter({ has: page.getByRole("radio", { name: "L" }) }).click();
    const lTable = page.getByRole("table", { name: "اندازه‌های سایز L" });
    await expect(lTable).toBeVisible();
    await expect(lTable).toContainText("59 سانتی‌متر");
    await expect(lTable).not.toContainText("56 سانتی‌متر");
    await expect(page.getByText("توضیح مشترک سایز L", { exact: true })).toBeVisible();

    const gallery = page.getByRole("region", { name: "تصاویر محصول" });
    const mainImage = gallery.getByRole("img");
    await expect(mainImage).toHaveAttribute("alt", "Hoodie 01 Black front");
    await gallery.getByRole("button", { name: "تصویر بعدی" }).click();
    await expect(mainImage).toHaveAttribute("alt", "Hoodie 01 Black detail");

    await page.getByRole("link", { name: "انتخاب رنگ White" }).click();
    await expect(page).toHaveURL(/color=white/);
    await expect(mainImage).toHaveAttribute("alt", "Hoodie 01 White front");
    await expect(page.getByText("ناموجود", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("M : 0").locator("..")).toHaveClass(/border-border\/60/);
    await expect(page.getByText("M : 0").locator("..")).toHaveClass(/opacity-70/);
    await expect(page.getByRole("radio", { name: "M" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "ناموجود", exact: true })).toBeDisabled();
    await expect(page.getByText("این کالا در حال حاضر موجود نیست.", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "بازگشت به محصولات" }).click();
    await expect(page).toHaveURL(/\/fa\/products$/);
  });

  test("هر کارت رنگی صفحه مستقل دارد و فقط سایزهای همان رنگ را نمایش می‌دهد", async ({ page }) => {
    await page.goto("/fa/products/e2e-hoodie-01/black");
    await expect(page.getByRole("heading", { level: 1, name: "Hoodie 01" })).toBeVisible();
    let gallery = page.getByRole("region", { name: "تصاویر محصول" });
    await expect(gallery.getByRole("img")).toHaveAttribute("alt", "Hoodie 01 Black front");
    await expect(page.locator("section.min-w-0 > div.mt-2").getByText("Black", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "انتخاب رنگ White" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "M" })).toBeEnabled();

    await page.goto("/fa/products/e2e-hoodie-01/white");
    gallery = page.getByRole("region", { name: "تصاویر محصول" });
    await expect(gallery.getByRole("img")).toHaveAttribute("alt", "Hoodie 01 White front");
    await expect(page.locator("section.min-w-0 > div.mt-2").getByText("White", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "انتخاب رنگ Black" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "M" })).toBeDisabled();
  });

  test("قیمت تخفیف‌خورده فقط در صورت وجود نشان داده می‌شود", async ({ page }) => {
    await page.goto("/fa/products/e2e-hoodie-02");
    await expect(page.locator("del")).toHaveCount(1);
    await page.goto("/fa/products/e2e-hoodie-04");
    await expect(page.locator("del")).toHaveCount(0);
  });

  test("اشتراک‌گذاری محصول لینک صفحه همان محصول را در پنجره کپی می‌کند", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/fa/products/e2e-hoodie-01?color=white");

    await page.getByRole("button", { name: "اشتراک‌گذاری محصول" }).first().click();
    const dialog = page.getByRole("dialog", { name: "اشتراک‌گذاری محصول" });
    await expect(dialog).toBeVisible();

    const expectedUrl = new URL("/fa/products/e2e-hoodie-01?color=white", page.url()).toString();
    const telegram = new URL((await dialog.getByRole("link", { name: "تلگرام" }).getAttribute("href"))!);
    expect(telegram.searchParams.get("url")).toBe(expectedUrl);

    await dialog.getByRole("button", { name: "کپی لینک محصول" }).click();
    await expect(dialog.getByRole("status")).toHaveText("لینک محصول کپی شد.");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedUrl);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("محصول ناشناخته 404 است", async ({ page }) => {
    const response = await page.goto("/fa/products/does-not-exist");
    expect(response?.status()).toBe(404);
  });
});

test.describe("کاتالوگ موبایل", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("دسته‌بندی بافت از منوی موبایل قابل دسترسی است", async ({ page }) => {
    await page.goto("/fa");
    await page.getByRole("button", { name: "باز کردن منو" }).click();
    const menu = page.getByRole("dialog");
    await menu.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
    await menu.getByRole("link", { name: "بافت" }).click();
    await expect(page).toHaveURL(/\/fa\/categories\/knitwear$/);
    await expect(page.getByRole("heading", { level: 1, name: "بافت" })).toBeVisible();
  });

  test("فیلترها در دیالوگ باز می‌شوند و صفحه اسکرول افقی ندارد", async ({ page }) => {
    await page.goto("/fa/products");
    expect(await noHorizontalOverflow(page)).toBe(true);
    const dialog = page.getByRole("dialog", { name: "فیلترها" });
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "فیلترها" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "فیلترها" }).click();
    await dialog.getByRole("checkbox", { name: "تی شرت" }).check();
    await expect(page).toHaveURL(/draft_category=t-shirts/);
    await expect(page).toHaveURL(/filter_preview=1/);
    await expect(page).toHaveURL(/filters_open=1/);
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "۳۰ محصول" })).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: "تی شرت" })).toBeChecked();
    await expect(dialog.getByRole("group", { name: "رنگ" })).toBeVisible();
    await expect(dialog.getByRole("group", { name: "سایز" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "اعمال فیلترها (۱۵)" })).toBeVisible();

    const browserDiagnostics = captureBrowserDiagnostics(page);
    await dialog.getByRole("button", { name: /اعمال فیلترها/ }).click();
    await expect(page).toHaveURL(/category=t-shirts/);
    await expect(page).not.toHaveURL(/draft_category=/);
    await expect(page).not.toHaveURL(/filter_preview=1/);
    await expect(dialog).toBeHidden();
    await expect(cards(page)).toHaveCount(15, { timeout: 3000 });
    const renderedPageState = await page.locator("body").evaluate((body) => ({
      url: window.location.href,
      text: body.innerText.slice(0, 3000),
      grids: Array.from(body.querySelectorAll("ul")).map((list) => ({
        className: list.className,
        links: list.querySelectorAll("a").length,
      })),
      alerts: Array.from(body.querySelectorAll('[role="alert"]')).map((alert) => alert.textContent),
    }));
    const renderedCardHrefs = await cards(page).evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href")));
    expect(renderedCardHrefs, "Rendered catalog state after applying t-shirts: " + JSON.stringify({ ...renderedPageState, browserDiagnostics })).toHaveLength(15);
    expect(renderedCardHrefs.filter((href) => href?.includes("/e2e-tee-")), "Unexpected rendered catalog cards: " + JSON.stringify(renderedCardHrefs)).toHaveLength(15);
    expect(renderedCardHrefs.filter((href) => href?.includes("/e2e-hoodie-")), "Hoodie cards leaked into t-shirt results: " + JSON.stringify(renderedCardHrefs)).toHaveLength(0);
  });

  test("صفحه جزئیات محصول در موبایل سرریز افقی ندارد", async ({ page }) => {
    await page.goto("/fa/products/e2e-hoodie-01");
    await expect(page.getByRole("heading", { level: 1, name: "Hoodie 01" })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  });
});
