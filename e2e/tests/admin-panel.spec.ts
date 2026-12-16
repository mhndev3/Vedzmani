import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Page } from "./fixtures";

const backendDir = process.env.E2E_BACKEND_DIR;
const python = process.env.E2E_PYTHON ?? "python";
const helperPath = path.join(__dirname, "..", "e2e_helper.py");

type Session = { sessionid: string; phone: string; orderId?: number };
let sessionCounter = 0;
function createSession(action: "session" | "admin_session" | "paid_order"): Session {
  if (!backendDir) throw new Error("E2E_BACKEND_DIR is required");
  sessionCounter += 1;
  const phone = `0912${String((Date.now() + sessionCounter) % 1_000_000).padStart(6, "0")}${sessionCounter % 10}`;
  const out = execFileSync(
    python,
    ["manage.py", "shell", "-c", `exec(open(${JSON.stringify(helperPath)}, encoding="utf-8").read())`],
    {
      cwd: backendDir,
      env: { ...process.env, E2E_ACTION: action, E2E_PHONE: phone },
      encoding: "utf8",
    },
  );
  const line = out.split(/\r?\n/).find((value) => value.startsWith("E2E_JSON:"));
  if (!line) throw new Error(`E2E helper produced no result:\n${out}`);
  return JSON.parse(line.slice("E2E_JSON:".length)) as Session;
}

async function applySession(page: Page, session: Session, baseURL: string) {
  await page.context().addCookies([
    { name: "sessionid", value: session.sessionid, url: baseURL, httpOnly: true, sameSite: "Lax" },
  ]);
}

test.describe("ویرایش پالت حالت شب", () => {
  test("ویرایش پالت تاریک مستقل از حالت پیش‌فرض است و پیش‌نمایش زنده را به‌روز می‌کند", async ({ page, baseURL }) => {
    test.setTimeout(60000);
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("admin_session");
    await applySession(page, session, baseURL!);
    await page.goto("/fa/admin-panel/storefront/theme");
    await expect(page.getByRole("heading", { name: "شخصی‌سازی ظاهر فروشگاه" })).toBeVisible();

    const beforeResponse = await page.request.get(new URL("/api/admin/storefront/theme/", baseURL!).toString());
    expect(beforeResponse.ok()).toBeTruthy();
    const before = await beforeResponse.json();
    const originalDarkPrimary = before.draft_settings.palette.dark.primary;

    await expect(page.getByText("در حال بارگذاری پیش‌نمایش فروشگاه…")).toBeHidden();
    await page.getByRole("button", { name: "طراحی حالت شب" }).click();
    await expect(page.getByRole("button", { name: "طراحی حالت شب" })).toHaveAttribute("aria-pressed", "true");
    try {
      await page.locator('input[type="color"][aria-label="رنگ اصلی برند و دکمه"]').fill("#334455");
      const preview = page.frameLocator('iframe[title="پیش‌نمایش زنده فروشگاه"]');
      await expect.poll(() => preview.locator("html").evaluate((element) => ({
        dark: element.classList.contains("dark"),
        primary: getComputedStyle(element).getPropertyValue("--primary").trim().toLowerCase(),
      }))).toEqual({ dark: true, primary: "#334455" });
  
      await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
      await expect(page.getByRole("status")).toContainText("پیش‌نویس قالب ذخیره شد");
      const savedResponse = await page.request.get(new URL("/api/admin/storefront/theme/", baseURL!).toString());
      const saved = await savedResponse.json();
      expect(saved.draft_settings.mode).toBe(before.draft_settings.mode);
      expect(saved.draft_settings.palette.dark.primary).toBe("#334455");
    } finally {
      await page.locator('input[type="color"][aria-label="رنگ اصلی برند و دکمه"]').fill(originalDarkPrimary);
      await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
      await expect(page.getByRole("status")).toContainText("پیش‌نویس قالب ذخیره شد");
    }
  });
});

test.describe("پنل مدیریت فروشگاه", () => {
  test("مدیر می‌تواند دسته‌بندی را بسازد، ویرایش کند و غیرفعال کند", async ({ page, baseURL }) => {
    test.setTimeout(120000);
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("admin_session");
    await applySession(page, session, baseURL!);
    const categoryName = `E2E Category ${Date.now()}`;
    const renamedCategory = `${categoryName} Updated`;

    await page.goto("/fa/admin-panel");
    await expect(page.getByRole("heading", { name: "پنل مدیریت" })).toBeVisible();
    await expect(page.getByRole("link", { name: /سایت کاستومایزر/ }).first()).toHaveAttribute("href", "/fa/admin-panel/storefront/theme");
    await expect(page.getByRole("link", { name: /مدیریت ویترین‌ها/ }).first()).toHaveAttribute("href", "/fa/admin-panel/homepage");
    await page.goto("/fa/admin-panel/storefront/theme");
    await expect(page.getByRole("heading", { name: "شخصی‌سازی ظاهر فروشگاه" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "پیش‌نمایش زنده" })).toBeVisible();
    await page.getByText("پس‌زمینه اختصاصی صفحه‌ها", { exact: true }).click();
    await page.getByLabel("انتخاب صفحه").selectOption("/products");
    await expect(page.locator('iframe[title="پیش‌نمایش زنده فروشگاه"]')).toHaveAttribute("src", "/fa/products");
    const productsPreview = page.frameLocator('iframe[title="پیش‌نمایش زنده فروشگاه"]');
    await expect(productsPreview.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
    await expect(productsPreview.locator("section[aria-labelledby='results-heading'] ul.grid")).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("در حال بارگذاری پیش‌نمایش فروشگاه…")).toBeHidden();
    await page.getByLabel("انتخاب صفحه").selectOption("/");
    await expect(page.getByText("در حال بارگذاری پیش‌نمایش فروشگاه…")).toBeHidden();
    const publicThemeBefore = await page.request.get(new URL("/api/catalog/storefront/theme/", baseURL!).toString());
    expect(publicThemeBefore.ok()).toBeTruthy();
    const publishedBefore = await publicThemeBefore.json();
    await page.getByRole("button", { name: "انتخاب از کتابخانه رسانه" }).click();
    const mediaHeading = page.getByRole("heading", { name: "انتخاب تصویر از کتابخانه رسانه" });
    await expect(mediaHeading).toBeVisible();
    await page.getByRole("button", { name: "بستن" }).click();
    await page.locator('input[type="color"][aria-label="رنگ اصلی برند و دکمه"]').fill("#4c1d95");
    await page.locator('input[type="color"][aria-label="رنگ پس‌زمینه صفحه"]').fill("#fef3c7");
    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
    await expect(page.getByRole("status")).toContainText("پیش‌نویس قالب ذخیره شد");
    const stillPublished = await page.request.get(new URL("/api/catalog/storefront/theme/", baseURL!).toString());
    expect((await stillPublished.json()).settings.palette.light.primary).toBe(publishedBefore.settings.palette.light.primary);
    await page.getByRole("button", { name: "انتشار قالب" }).click();
    await expect(page.getByRole("status")).toContainText("قالب جدید منتشر شد");
    const publishedTheme = await page.request.get(new URL("/api/catalog/storefront/theme/", baseURL!).toString());
    const publishedSettings = (await publishedTheme.json()).settings;
    expect(publishedSettings.palette.light.primary).toBe("#4c1d95");
    expect(publishedSettings.pages["/"].background_color).toBe("#fef3c7");
    await page.goto("/fa");
    await expect.poll(() => page.locator("html").evaluate((element) =>
      getComputedStyle(element).getPropertyValue("--store-light-primary").trim().toLowerCase(),
    )).toBe("#4c1d95");
    await page.goto("/fa/admin-panel/storefront/theme");
    await expect(page.getByRole("heading", { name: "شخصی‌سازی ظاهر فروشگاه" })).toBeVisible();
    await page.locator('input[type="color"][aria-label="رنگ اصلی برند و دکمه"]').fill(publishedBefore.settings.palette.light.primary);
    const originalPageSettings = publishedBefore.settings.pages?.["/"] ?? {};
    const backgroundSettings = page.locator("details").filter({
      has: page.getByText("پس‌زمینه اختصاصی صفحه‌ها", { exact: true }),
    });
    if (!(await backgroundSettings.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await backgroundSettings.locator("summary").click();
    }
    if (originalPageSettings.background_color) {
      await page.locator('input[type="color"][aria-label="رنگ پس‌زمینه صفحه"]').fill(originalPageSettings.background_color);
    } else {
      await page.getByRole("button", { name: "حذف رنگ اختصاصی" }).click();
    }
    await page.getByLabel("نشانی تصویر پس‌زمینه").fill(originalPageSettings.background_image ?? "");
    const draftSaveResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/api/admin/storefront/theme/") && response.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
    const draftSaveResponse = await draftSaveResponsePromise;
    const draftSaveBody = await draftSaveResponse.text();
    expect(draftSaveResponse.ok(), `Theme draft save failed (${draftSaveResponse.status()}): ${draftSaveBody}`).toBeTruthy();
    await expect(page.getByRole("status")).toContainText("پیش‌نویس قالب ذخیره شد");
    await page.getByRole("button", { name: "انتشار قالب" }).click();
    await expect(page.getByRole("status")).toContainText("قالب جدید منتشر شد");
    await page.goto("/fa/admin-panel/catalog/taxonomy");
    await expect(page.getByRole("heading", { name: "مدیریت دسته‌بندی‌های اصلی" })).toBeVisible();

    await page.getByLabel("نام دسته‌بندی").fill(categoryName);
    await page.getByRole("button", { name: "افزودن دسته" }).click();
    await expect(page.getByRole("status")).toContainText("دسته‌بندی اصلی جدید اضافه شد.");
    const category = page.locator("article").filter({ hasText: categoryName });
    await expect(category).toBeVisible();

    await category.getByRole("button", { name: "ویرایش نام" }).click();
    await page.getByLabel("نام دسته‌بندی").fill(renamedCategory);
    await page.getByRole("button", { name: "ذخیره نام" }).click();
    await expect(page.getByRole("status")).toContainText("نام دسته‌بندی به‌روزرسانی شد.");
    const renamed = page.locator("article").filter({ hasText: renamedCategory });
    await expect(renamed).toBeVisible();

    // Verify navigation from the storefront itself. The admin taxonomy page
    // can be scrolled, which intentionally hides the sticky header.
    await page.setViewportSize({ width: 390, height: 844 });
    const navigationResponse = page.waitForResponse((response) =>
      response.url().includes("/api/catalog/navigation-categories/") && response.ok()
    );
    await page.goto("/fa");
    await navigationResponse;
    await page.evaluate(() => window.scrollTo(0, 0));
    const openMenuButton = page.getByRole("button", { name: "باز کردن منو" });
    await expect(openMenuButton).toBeVisible();
    await openMenuButton.click();
    const navigationDialog = page.getByRole("dialog", { name: "منو" });
    await expect(navigationDialog).toBeVisible();
    await navigationDialog.locator("details summary").click();
    await expect(navigationDialog.getByRole("link", { name: renamedCategory })).toBeVisible();

    await page.goto("/fa/admin-panel/homepage");
    await expect(page.getByRole("heading", { name: "مدیریت ویترین‌های صفحه اصلی" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "ویترین‌های خودکار فروشگاه" })).toBeVisible();
    const directProductEditor = page.locator('a[href^="/fa/admin-panel/catalog?product_id="]').first();
    await expect(directProductEditor).toBeVisible();
    await page.goto(await directProductEditor.getAttribute("href")!);
    await expect(page.getByRole("heading", { name: "ویرایش محصول" })).toBeVisible();
    await expect(page.getByLabel("نام محصول")).not.toHaveValue("");
    await page.goto("/fa/admin-panel/homepage");
    await expect(page.getByRole("heading", { name: "ویترین‌های دسته‌بندی فعلی" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "ویترین‌های اختصاصی" })).toBeVisible();
    await page.getByRole("button", { name: `＋ ${renamedCategory}` }).click();
    await expect(page.getByRole("status")).toContainText(`ویترین دسته «${renamedCategory}» به صفحه اصلی اضافه شد.`);
    const featuredCategory = page.locator("article").filter({ hasText: renamedCategory }).last();
    await expect(featuredCategory.getByRole("button", { name: "حذف از ویترین" })).toBeVisible();
    await featuredCategory.getByRole("button", { name: "حذف از ویترین" }).click();
    await expect(page.getByRole("status")).toContainText(`ویترین دسته «${renamedCategory}» از صفحه اصلی برداشته شد`);

    await page.goto("/fa/admin-panel/catalog/taxonomy");
    await expect(renamed).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await renamed.getByRole("button", { name: "غیرفعال‌سازی" }).click();
    await expect(page.getByRole("status")).toContainText("دسته‌بندی غیرفعال شد");
    await expect(renamed).toContainText("غیرفعال");
  });

  test("مدیر محصول را با تخفیف، موجودی، اندازه و تصویر در یک جریان ثبت می‌کند", async ({ page, baseURL }) => {
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("admin_session");
    await applySession(page, session, baseURL!);
    const productName = `E2E Product ${Date.now()}`;
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJklEQVR4nGMU0bBhoCVgoqnpoxaMWjBqwagFoxaMWjBqwagFVAMAJcsAqFn5GIMAAAAASUVORK5CYII=",
      "base64",
    );

    await page.goto("/fa/admin-panel/catalog");
    await page.getByRole("button", { name: "＋ محصول جدید" }).click();
    await expect(page.getByRole("heading", { name: "ساخت محصول با رنگ‌ها و سایزها" })).toBeVisible();
    await page.getByLabel("نام محصول").fill(productName);
    await page.getByLabel("دسته‌بندی").selectOption({ label: "تی شرت" });
    await page.getByLabel("قیمت اصلی (تومان)").fill("125000");
    await page.getByLabel("درصد تخفیف (اختیاری)").fill("20");
    await page.getByLabel("توضیحات").fill("توضیحات محصول آزمایشی");
    await page.getByLabel("نام رنگ").first().fill("آبی آزمایشی");

    await page.getByPlaceholder("مثلاً 3XL یا ۴۶").fill("E2E Size");
    await page.getByRole("button", { name: "＋ افزودن سایز" }).click();
    await page.getByRole("checkbox", { name: "E2E Size" }).check();
    const stockInput = page.getByRole("spinbutton", { name: "موجودی سایز E2E Size" });
    const increaseStock = page.getByRole("button", { name: "افزایش موجودی سایز E2E Size" });
    await increaseStock.click();
    await increaseStock.click();
    await increaseStock.click();
    await expect(stockInput).toHaveValue("3");
    await page.getByRole("button", { name: "کاهش موجودی سایز E2E Size" }).click();
    await increaseStock.click();
    await page.getByRole("button", { name: "＋ افزودن اندازه" }).click();
    await page.getByLabel("نام اندازه").fill("قد لباس");
    await page.getByLabel("مقدار").fill("65");
    await page.getByLabel("واحد (اختیاری)").fill("سانتی‌متر");
    await page.getByLabel("تصاویر این رنگ (اختیاری)").setInputFiles([
      { name: "e2e-product-front.png", mimeType: "image/png", buffer: png },
      { name: "e2e-product-back.png", mimeType: "image/png", buffer: png },
    ]);
    await expect(page.getByText("مجموع موجودی اولیه محصول")).toBeVisible();
    await expect(page.getByText("۳ عدد")).toBeVisible();
    await page.getByRole("button", { name: "ذخیره محصول" }).click();
    await expect(page.getByRole("status")).toContainText("محصول، رنگ‌ها، سایزها و تصاویر انتخاب‌شده ساخته شدند.", { timeout: 15000 });
    await expect(page.getByRole("heading", { name: productName }).first()).toBeVisible();
    await expect(page.getByText("۱۰۰٬۰۰۰ تومان").first()).toBeVisible();

    const editedName = `${productName} Updated`;
    await page.getByRole("button", { name: "ویرایش مشخصات" }).click();
    await page.getByLabel("نام محصول").fill(editedName);
    await page.getByLabel("درصد تخفیف (اختیاری)").fill("10");
    await page.getByRole("button", { name: "ذخیره همه تغییرات" }).last().click();
    await expect(page.getByRole("heading", { name: editedName }).first()).toBeVisible();
    await expect(page.getByText("۱۱۲٬۵۰۰ تومان").first()).toBeVisible();

    // New products are drafts by default. Publish it explicitly before checking
    // that its discount automatically places it on the public homepage shelf.
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "انتشار مجدد در فروشگاه" }).click();
    await expect(page.getByRole("status")).toContainText("محصول منتشر شد.");

    const discountedResponse = await page.request.get("/api/catalog/products/?sale_only=true&page_size=60");
    expect(discountedResponse.ok()).toBeTruthy();
    const discountedPayload = await discountedResponse.json() as {
      results: { id: number; name: string; slug: string }[];
    };
    const newlyDiscounted = discountedPayload.results.find((item) => item.name === editedName);
    expect(newlyDiscounted?.slug, "The edited product must be returned by the sale-only catalog endpoint").toBeTruthy();

    await page.goto("/fa");
    const discountShelf = page.locator("section[aria-labelledby='home-discounted-products']");
    await expect(discountShelf).toBeVisible();
    await expect(discountShelf.locator(`a[href*="/products/${newlyDiscounted!.slug}"]`).first()).toBeVisible();

    // Remove this temporary fixture from the public catalog so it cannot change
    // product counts or newest-shelf expectations in the other E2E specs.
    await page.goto(`/fa/admin-panel/catalog?product_id=${newlyDiscounted!.id}`);
    const unpublish = page.getByRole("button", { name: "خارج کردن از فروشگاه" });
    await expect(unpublish).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await unpublish.click();
    await expect(page.getByRole("status")).toContainText("محصول از فروشگاه خارج شد");
    const afterUnpublish = await page.request.get("/api/catalog/products/?sale_only=true&page_size=60");
    const afterUnpublishBody = await afterUnpublish.json() as { results: { slug: string }[] };
    expect(afterUnpublishBody.results.some((item) => item.slug === newlyDiscounted!.slug)).toBe(false);
  });

  test("مدیر متن و برچسب یک بخش صفحه اصلی را ویرایش و منتشر می‌کند", async ({ page, baseURL }) => {
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("admin_session");
    await applySession(page, session, baseURL!);
    const originalTitle = `E2E Home Section ${Date.now()}`;
    const updatedTitle = `${originalTitle} Updated`;

    await page.goto("/fa/admin-panel/homepage");
    await page.getByPlaceholder("جستجوی محصول…").fill("Hoodie 01");
    const chosenProduct = page.getByRole("checkbox", { name: /Hoodie 01/ });
    await expect(chosenProduct).toBeVisible();
    await chosenProduct.check();
    await page.getByLabel("عنوان بخش").fill(originalTitle);
    await page.getByLabel("نوع یا برچسب دلخواه بخش (متن آزاد)").fill("E2E Text Label");
    await page.getByLabel("وضعیت").selectOption("published");
    await page.getByRole("button", { name: "ساخت بخش" }).click();
    await expect(page.getByRole("heading", { name: originalTitle })).toBeVisible();

    const sectionCard = page.locator("article").filter({ hasText: originalTitle });
    await expect(sectionCard.getByRole("link", { name: "Hoodie 01" })).toBeVisible();

    await sectionCard.getByRole("button", { name: "ویرایش" }).click();
    await page.getByRole("checkbox", { name: /Hoodie 01/ }).uncheck();
    await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
    await expect(sectionCard.getByRole("link", { name: "Hoodie 01" })).toHaveCount(0);

    await sectionCard.getByRole("button", { name: "ویرایش" }).click();
    await page.getByRole("checkbox", { name: /Hoodie 01/ }).check();
    await page.getByLabel("عنوان بخش").fill(updatedTitle);
    await page.getByLabel("نوع یا برچسب دلخواه بخش (متن آزاد)").fill("E2E Updated Label");
    await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
    await expect(page.getByRole("heading", { name: updatedTitle })).toBeVisible();
    await expect(sectionCard.getByRole("link", { name: "Hoodie 01" })).toBeVisible();
    const updatedSectionCard = page.locator("article").filter({
      has: page.getByRole("heading", { name: updatedTitle, exact: true }),
    });

    const secondTitle = `${originalTitle} Second`;
    await page.getByRole("button", { name: "بخش جدید" }).click();
    await page.getByLabel("عنوان بخش").fill(secondTitle);
    await page.getByRole("button", { name: "ساخت بخش" }).click();
    const secondCard = page.locator("article").filter({ hasText: secondTitle });
    await expect(secondCard).toBeVisible();
    await secondCard.getByRole("button", { name: "↑" }).click();
    await expect(secondCard).toContainText("ترتیب 1 پس از بخش‌های اصلی");
    await expect(updatedSectionCard).toContainText("ترتیب 2 پس از بخش‌های اصلی");
    page.once("dialog", (dialog) => dialog.accept());
    const deleteSectionResponsePromise = page.waitForResponse((response) =>
      response.url().includes("/api/admin/homepage/sections/") &&
      response.request().method() === "DELETE",
    );
    await secondCard.getByRole("button", { name: "حذف بخش" }).click();
    const deleteSectionResponse = await deleteSectionResponsePromise;
    expect(deleteSectionResponse.status(), "Homepage showcase deletion must be authorized and persisted").toBe(204);
    await expect(page.getByRole("status")).toContainText("بخش صفحه اصلی حذف شد.");
    await expect(page.getByRole("heading", { name: secondTitle })).toHaveCount(0);

    await page.goto("/fa");
    await expect(page.getByRole("heading", { name: updatedTitle })).toBeVisible();
  });

  test("مدیر فقط تصویر بنر را بارگذاری می‌کند و اسلایدر صفحه اصلی را مدیریت می‌کند", async ({ page, baseURL }) => {
    test.setTimeout(120000);
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("admin_session");
    await applySession(page, session, baseURL!);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJklEQVR4nGMU0bBhoCVgoqnpoxaMWjBqwagFoxaMWjBqwagFVAMAJcsAqFn5GIMAAAAASUVORK5CYII=",
      "base64",
    );

    await page.goto("/fa/admin-panel/homepage/banners");
    await expect(page.getByRole("heading", { name: "مدیریت بنرها و محتوای تصویری" })).toBeVisible();

    const uploadBanner = async (filename: string) => {
      await page.getByRole("button", { name: "＋ بنر جدید" }).click();
      await page.getByLabel(/تصویر بنر/).setInputFiles({
        name: filename,
        mimeType: "image/png",
        buffer: png,
      });
      await page.getByRole("button", { name: "افزودن تصویر بنر" }).click();
      await expect(page.getByRole("status")).toContainText("تصویر بنر صفحه اصلی ذخیره شد.");
    };

    await uploadBanner("e2e-banner-one.png");
    await uploadBanner("e2e-banner-two.png");

    await page.goto("/fa/admin-panel/storefront/theme");
    await expect(page.getByRole("heading", { name: "شخصی‌سازی ظاهر فروشگاه" })).toBeVisible();
    await page.getByText("پس‌زمینه اختصاصی صفحه‌ها", { exact: true }).click();
    await page.getByRole("button", { name: "انتخاب از کتابخانه رسانه" }).click();
    const mediaHeading = page.getByRole("heading", { name: "انتخاب تصویر از کتابخانه رسانه" });
    await expect(mediaHeading).toBeVisible();
    const mediaPanel = mediaHeading.locator("xpath=../..");
    const mediaChoice = mediaPanel.locator("button:has(img)").first();
    await expect(mediaChoice).toBeVisible();
    await mediaChoice.click();
    await expect(page.getByRole("status")).toContainText("برای این صفحه انتخاب شد");
    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
    await expect(page.getByRole("status")).toContainText("پیش‌نویس قالب ذخیره شد");
    await page.getByRole("button", { name: "انتشار قالب" }).click();
    await expect(page.getByRole("status")).toContainText("قالب جدید منتشر شد");
    const publishedThemeWithImage = await page.request.get(new URL("/api/catalog/storefront/theme/", baseURL!).toString());
    expect((await publishedThemeWithImage.json()).settings.pages["/"].background_image).toContain("/media/");
    await page.goto("/fa/admin-panel/homepage/banners");

    const bannerCards = page.locator("article").filter({ has: page.getByRole("button", { name: "حذف" }) });
    await expect(bannerCards).toHaveCount(2);
    await expect(bannerCards.nth(0)).toContainText("تصویر 1");
    await expect(bannerCards.nth(1)).toContainText("تصویر 2");

    await bannerCards.nth(1).getByRole("button", { name: "بالا" }).click();
    await expect(page.getByRole("status")).toContainText("ترتیب بنرهای صفحه اصلی ذخیره شد");
    await expect(bannerCards.nth(0)).toContainText("تصویر 1");
    await expect(bannerCards.nth(1)).toContainText("تصویر 2");

    const slideshowToggle = page.getByRole("checkbox");
    await expect(slideshowToggle).toBeEnabled();
    if (await slideshowToggle.isChecked()) {
      await slideshowToggle.uncheck();
      await expect(page.getByRole("status")).toContainText("نمایش اسلایدی خاموش شد");
    }

    await page.goto("/fa");
    await expect(page.getByRole("button", { name: "بنر بعدی" })).toHaveCount(0);

    await page.goto("/fa/admin-panel/homepage/banners");
    if (!(await slideshowToggle.isChecked())) {
      await slideshowToggle.check();
      await expect(page.getByRole("status")).toContainText("نمایش اسلایدی فعال شد");
    }

    await page.goto("/fa");
    await page.mouse.move(0, 0);
    await expect(page.getByRole("button", { name: "بنر بعدی" })).toBeVisible();
    const publicBanners = await page.request.get(new URL("/api/catalog/homepage-banners/", baseURL!).toString());
    expect(publicBanners.ok()).toBeTruthy();
    const payload = await publicBanners.json();
    const bannerItems = Array.isArray(payload) ? payload : payload.banners ?? [];
    expect(bannerItems.length).toBeGreaterThanOrEqual(2);
  });

  test("مدیر وضعیت سفارش پرداخت‌شده را تغییر می‌دهد و مشتری همان وضعیت را در پروفایل می‌بیند", async ({ page, baseURL }) => {
    test.setTimeout(60000);
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const admin = createSession("admin_session");
    const customer = createSession("paid_order");
    if (!customer.orderId) throw new Error("paid_order helper did not return an order ID");
    await applySession(page, admin, baseURL!);
    await page.goto("/fa/admin-panel/orders");
    await expect(page.getByRole("heading", { name: "مدیریت سفارش‌ها" })).toBeVisible();

    const localizedOrderId = Number(customer.orderId).toLocaleString("fa-IR");
    const orderButton = page.getByRole("button", { name: new RegExp(`سفارش #${localizedOrderId}`) });
    await expect(orderButton).toBeVisible();
    await orderButton.click();
    const detailsPanel = page.locator("main > div.grid > section").nth(1);
    await expect(detailsPanel.getByText("وضعیت سفارش:")).toContainText("درحال بررسی");

    const statusSelect = detailsPanel.getByLabel("وضعیت سفارش");
    const saveStatusButton = detailsPanel.getByRole("button", { name: "ذخیره وضعیت" });
    await statusSelect.selectOption("shipped");
    await expect(statusSelect).toHaveValue("shipped");
    await expect(saveStatusButton).toBeEnabled();
    await saveStatusButton.click();
    await expect(detailsPanel.getByText("وضعیت سفارش:")).toContainText("ارسال شده");
    await statusSelect.selectOption("confirmed");
    await expect(statusSelect).toHaveValue("confirmed");
    await expect(saveStatusButton).toBeEnabled();
    await saveStatusButton.click();
    await expect(detailsPanel.getByText("وضعیت سفارش:")).toContainText("تأیید شده");

    const customerContext = await page.context().browser()!.newContext();
    const customerPage = await customerContext.newPage();
    await applySession(customerPage, customer, baseURL!);
    await customerPage.goto("/fa/profile", { waitUntil: "domcontentloaded" });
    await expect(customerPage.getByRole("heading", { name: "تاریخچه خرید" })).toBeVisible();
    await expect(customerPage.getByText("تأیید شده").first()).toBeVisible();
    await customerContext.close();
  });

  test("مشتری عادی نه داشبورد مدیریت را می‌بیند و نه API دسته‌بندی ادمین را می‌خواند", async ({ page, baseURL }) => {
    test.skip(!backendDir, "E2E_BACKEND_DIR not set");
    const session = createSession("session");
    await applySession(page, session, baseURL!);

    const response = await page.request.get(new URL("/api/admin/catalog/categories/", baseURL!).toString());
    expect(response.status()).toBe(403);

    await page.goto("/fa/admin-panel");
    await expect(page.getByRole("heading", { name: "دسترسی مدیریت" })).toBeVisible();
    await expect(page.getByRole("link", { name: "ورود مدیر" })).toHaveAttribute("href", /\/fa\/sign-in\?next=/);
  });
});
