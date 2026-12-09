import { expect, test } from "./fixtures";

test("storefront uses Persian RTL and the header contains only the agreed links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa/about");
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  for (const removed of ["تماس با ما", "بازگشت کالا", "پروفایل", "سبد خرید"]) {
    await expect(nav.getByRole("link", { name: removed })).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "حساب کاربری" })).toBeVisible();
});

test("About page shows the provisional brand story in a readable contrasting card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa/about");

  const story = page.getByRole("region", { name: "داستان ودزمانی" });
  await expect(story).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "درباره ما" })).toBeVisible();
  await expect(story.locator("p")).toHaveCount(6);
  await expect(story).toHaveClass(/bg-muted\/70/);
  await expect(story).toHaveClass(/rounded-3xl/);
  const storyText = story.locator("div.space-y-6");
  await expect(storyText).toHaveClass(/text-center/);
  await expect(storyText).toHaveClass(/text-lg/);
  await expect(storyText).toHaveClass(/leading-9/);

  const heading = page.getByRole("heading", { level: 1, name: "درباره ما" });
  await expect(heading).toHaveAttribute("dir", "ltr");
  const headingDotGroups = heading.locator("> span[aria-hidden='true']");
  await expect(headingDotGroups).toHaveCount(2);
  await expect(headingDotGroups.nth(0).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(1).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(0).locator("> span").nth(0)).toHaveClass(/h-1 w-1/);
  await expect(headingDotGroups.nth(0).locator("> span").nth(2)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(0)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(2)).toHaveClass(/h-1 w-1/);
  await expect(page.locator(".about-dot-accent")).toHaveCount(0);
  await expect(story.locator('[aria-hidden="true"]')).toHaveCount(0);
  await expect(story).toContainText("به ودزمانی خوش اومدی!");
  await expect(story).toContainText("انتخاب تو نشون دهنده بخشی از شخصیتته");
  await expect(story).toContainText("هدف ما فقط فروش لباس نیست!");
  await expect(story).toContainText("بهترین نسخه از استایل خودتو اینجا تجربه کن.");
});

test("mobile viewport fills the device width without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const viewport = page.locator('meta[name="viewport"]');
  await expect(viewport).toHaveAttribute("content", /width=device-width/);
  await expect(viewport).toHaveAttribute("content", /initial-scale=1/);

  const dimensions = await page.evaluate(() => {
    const documentWidth = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        // Carousel cards may sit outside the visible viewport by design, but only
        // inside their own horizontal scroll container. They must not count as
        // document-level overflow.
        return !element.parentElement?.closest('[style*="overflow"], .overflow-x-auto, .overflow-x-scroll');
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === "string" ? element.className.slice(0, 140) : "",
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((element) => element.width > documentWidth + 1 || element.left < -1 || element.right > documentWidth + 1)
      .sort((a, b) => b.width - a.width)
      .slice(0, 8);
    return {
      innerWidth: window.innerWidth,
      documentWidth,
      bodyWidth: document.body.getBoundingClientRect().width,
      scrollWidth: document.documentElement.scrollWidth,
      heroWidth: document.querySelector<HTMLElement>("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی'], section[aria-label='بنر ویژه ودزمانی']")?.getBoundingClientRect().width ?? 0,
      categoriesWidth: document.querySelector("section[aria-labelledby='home-categories']")?.getBoundingClientRect().width ?? 0,
      offenders,
    };
  });

  expect(dimensions.documentWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.bodyWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.scrollWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.documentWidth + 1);
  expect(dimensions.heroWidth).toBeGreaterThan(350);
  expect(dimensions.categoriesWidth).toBeGreaterThan(350);
  expect(dimensions.offenders, JSON.stringify(dimensions.offenders)).toEqual([]);
});

test("homepage product carousel scrolls internally without widening the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");
  const track = page.locator("section[aria-labelledby='home-newest-products'] [dir='rtl']");
  await expect(track).toBeVisible();
  const before = await track.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(before.scrollWidth).toBeGreaterThan(before.clientWidth);
  await track.evaluate((element) => {
    element.scrollTo({ left: -element.scrollWidth, behavior: "instant" });
  });
  const after = await track.evaluate((element) => ({
    scrollLeft: element.scrollLeft,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(after.scrollLeft).toBeLessThan(0);
  // Compare document width with the actual device viewport, not the narrower
  // carousel viewport nested inside the page's horizontal padding.
  expect(after.pageWidth).toBeLessThanOrEqual(after.viewportWidth + 1);
});

test("homepage newest carousel resumes three seconds after the last pointer movement", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const section = page.locator("section[aria-labelledby='home-newest-products']");
  await section.scrollIntoViewIfNeeded();
  const track = section.locator("[dir='rtl']");
  const interactionArea = track.locator("xpath=..");
  await expect(track).toBeVisible();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).not.toBe(0);

  const bounds = await interactionArea.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + 12, bounds!.y + 12);
  await page.waitForTimeout(2400);

  // A later pointer movement restarts the inactivity window.
  await page.mouse.move(bounds!.x + 24, bounds!.y + 12);
  const pausedAt = await track.evaluate((element) => element.scrollLeft);
  await page.waitForTimeout(2500);
  expect(await track.evaluate((element) => element.scrollLeft)).toBeCloseTo(pausedAt, 1);

  await expect.poll(
    async () => Math.abs((await track.evaluate((element) => element.scrollLeft)) - pausedAt),
    { timeout: 1500 },
  ).toBeGreaterThan(0.1);
});

test("hero banner uses supplied VZ artwork and is not a link", async ({ page }) => {
  await page.goto("/fa");
  const hero = page.locator("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی']").first();
  if (await hero.count()) {
    await expect(hero).toBeVisible();
    await expect(hero.locator("img").first()).toBeVisible();
    await expect(hero.locator("a")).toHaveCount(0);
  } else {
    const fallback = page.locator("section[aria-label='بنر ویژه ودزمانی']");
    await expect(fallback).toBeVisible();
    await expect(fallback.locator("img")).toHaveAttribute("src", /vedzmani-banner-vz\.svg/);
    await expect(fallback.locator("a")).toHaveCount(0);
  }
});

test("homepage shows the requested square categories and newest seven products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const categories = page.locator("section[aria-labelledby='home-categories']");
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-right/);
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-2xl/);
  await expect(categories.getByRole("link")).toHaveCount(5);
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);

  const expectedCategories = [
    { name: "دورس", href: "/fa/categories/sweatshirts", placement: "col-span-2" },
    { name: "بافت", href: "/fa/categories/knitwear", placement: "col-span-2" },
    { name: "شلوار", href: "/fa/categories/jeans", placement: "col-span-2" },
    { name: "هودی", href: "/fa/categories/hoodies", placement: "col-start-2" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets", placement: "col-start-4" },
  ];
  for (const [index, category] of expectedCategories.entries()) {
    const link = categories.getByRole("link", { name: category.name, exact: true });
    await expect(link).toHaveAttribute("href", category.href);
    await expect(link.locator("span").first()).toHaveClass(/aspect-square/);
    await expect(link.locator("span").first()).toHaveClass(/rounded-2xl/);
    await expect(categories.locator("li").nth(index)).toHaveClass(new RegExp(category.placement));
  }

  const categoryImage = categories.locator("img").first();
  await expect(categoryImage).toHaveAttribute("src", /\/media\//);
  await expect(categoryImage).not.toHaveAttribute("src", /_next\/image/);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);
  await expect(categories.getByRole("link")).toHaveCount(5);

  const newest = page.locator("section[aria-labelledby='home-newest-products']");
  await expect(newest.getByRole("heading", { name: "جدیدترین‌ها" })).toBeVisible();
  await expect(newest.locator("[dir='rtl'] > ul > li:not([aria-hidden='true'])")).toHaveCount(7);
});

test("joggers category uses the requested Persian label", async ({ page }) => {
  await page.goto("/fa/categories/joggers");
  await expect(page.getByRole("heading", { level: 1, name: "شلوار جاگر" })).toBeVisible();
});

test("theme toggle changes only the mode surfaces and resets to light on reload", async ({ page }) => {
  await page.goto("/fa");
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "حالت تیره" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect.poll(() => html.evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      background: styles.getPropertyValue("--background").trim().toLowerCase(),
      card: styles.getPropertyValue("--card").trim().toLowerCase(),
      muted: styles.getPropertyValue("--muted").trim().toLowerCase(),
      primary: styles.getPropertyValue("--primary").trim().toLowerCase(),
    };
  })).toEqual({
    background: "#090909",
    card: "#101010",
    muted: "#181818",
    primary: "#6a2931",
  });
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "حالت تیره" })).toBeVisible();
});

test("hamburger menu contains the requested categories and support links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");
  await page.getByRole("button", { name: "باز کردن منو" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
  const categories = [
    { name: "دورس" },
    { name: "پیراهن" },
    { name: "تی شرت" },
    { name: "هودی" },
    { name: "کاپشن" },
    { name: "جکت", href: "/fa/categories/jackets" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets" },
    { name: "شلوار جین" },
    { name: "شلوار پارچه ای" },
    { name: "شلوار جاگر" },
    { name: "کتونی" },
    { name: "اکسسوری" },
  ];
  for (const category of categories) {
    const link = dialog.getByRole("link", { name: category.name, exact: true });
    await expect(link).toBeVisible();
    if (category.href) await expect(link).toHaveAttribute("href", category.href);
  }
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(dialog.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("cart icon badge stays current when the initial cart request resolves after add-to-cart", async ({ page }) => {
  let releaseInitialGet!: () => void;
  const initialGet = new Promise<void>((resolve) => {
    releaseInitialGet = resolve;
  });
  let initialGetPending = true;

  await page.route("**/api/cart/", async (route) => {
    if (initialGetPending) {
      initialGetPending = false;
      await initialGet;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 0 }),
    });
  });
  await page.route("**/api/auth/csrf/", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ csrfToken: "e2e-csrf" }) }),
  );
  await page.route("**/api/cart/items/", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 1 }),
    }),
  );

  await page.goto("/fa/products/e2e-hoodie-01");
  const cartUpdated = page.evaluate(
    () => new Promise<void>((resolve) => window.addEventListener("vedzmani:cart-updated", () => resolve(), { once: true })),
  );
  await page.locator("label").filter({ has: page.getByRole("radio", { name: "M" }) }).click();
  await page.getByRole("button", { name: "افزودن به سبد خرید" }).click();
  await cartUpdated;

  // Release the stale initial GET only after the successful mutation event reached the header.
  releaseInitialGet();
  await expect(page.getByRole("link", { name: "سبد خرید، ۱ کالا" })).toBeVisible();
});

test("header remains visible and sticky while scrolling", async ({ page }) => {
  await page.goto("/fa/products");
  const header = page.locator("header").first();
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await expect(header).not.toHaveAttribute("aria-hidden", "true");
});

test("header search opens and blank search does not show products", async ({ page }) => {
  await page.goto("/fa");
  await page.getByRole("button", { name: "جستجوی محصولات" }).click();
  const input = page.getByRole("searchbox", { name: "جستجوی نام یا کد محصول" });
  await expect(input).toBeVisible();
  await expect(page.locator("#navbar-search-results")).toHaveCount(0);
  await expect(page.getByText("جستجوهای اخیر")).toHaveCount(0);
});


test("product actions appear on the product detail gallery, not on homepage cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const firstCard = page.locator("section[aria-labelledby='home-newest-products'] li").first();
  const productLink = firstCard.locator("a[href*='/products/']").first();
  await expect(productLink).toBeVisible();
  await expect(firstCard.getByRole("button", { name: /علاقه‌مندی‌ها|اشتراک‌گذاری محصول/ })).toHaveCount(0);

  const href = await productLink.getAttribute("href");
  expect(href).toBeTruthy();
  await page.goto(href!);
  await expect(page.getByRole("button", { name: "افزودن به علاقه‌مندی‌ها" })).toBeVisible();
  await expect(page.getByRole("button", { name: "اشتراک‌گذاری محصول" })).toBeVisible();
});

test("product detail color switch updates the canonical query route and legacy variant URLs redirect", async ({ page }) => {
  const response = await page.request.get("/api/catalog/products/?page_size=60");
  expect(response.ok()).toBeTruthy();
  const body = await response.json() as {
    results: { slug: string; colors: { name: string; slug: string }[] }[];
  };
  const product = body.results.find(item => item.slug && item.colors?.length > 1);
  test.skip(!product, "No active product with multiple colors is available in this test database.");
  const firstColor = product!.colors[0];
  const secondColor = product!.colors[1];

  await page.goto(`/fa/products/${encodeURIComponent(product!.slug)}?color=${encodeURIComponent(firstColor.slug)}`);
  const secondSwatch = page.getByRole("link", { name: `انتخاب رنگ ${secondColor.name}` });
  await expect(secondSwatch).toBeVisible();
  await secondSwatch.click();
  await expect(page).toHaveURL(new RegExp(`/fa/products/${product!.slug}\\?color=${encodeURIComponent(secondColor.slug)}import { expect, test } from "./fixtures";

test("storefront uses Persian RTL and the header contains only the agreed links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa/about");
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  for (const removed of ["تماس با ما", "بازگشت کالا", "پروفایل", "سبد خرید"]) {
    await expect(nav.getByRole("link", { name: removed })).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "حساب کاربری" })).toBeVisible();
});

test("About page shows the provisional brand story in a readable contrasting card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa/about");

  const story = page.getByRole("region", { name: "داستان ودزمانی" });
  await expect(story).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "درباره ما" })).toBeVisible();
  await expect(story.locator("p")).toHaveCount(6);
  await expect(story).toHaveClass(/bg-muted\/70/);
  await expect(story).toHaveClass(/rounded-3xl/);
  const storyText = story.locator("div.space-y-6");
  await expect(storyText).toHaveClass(/text-center/);
  await expect(storyText).toHaveClass(/text-lg/);
  await expect(storyText).toHaveClass(/leading-9/);

  const heading = page.getByRole("heading", { level: 1, name: "درباره ما" });
  await expect(heading).toHaveAttribute("dir", "ltr");
  const headingDotGroups = heading.locator("> span[aria-hidden='true']");
  await expect(headingDotGroups).toHaveCount(2);
  await expect(headingDotGroups.nth(0).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(1).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(0).locator("> span").nth(0)).toHaveClass(/h-1 w-1/);
  await expect(headingDotGroups.nth(0).locator("> span").nth(2)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(0)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(2)).toHaveClass(/h-1 w-1/);
  await expect(page.locator(".about-dot-accent")).toHaveCount(0);
  await expect(story.locator('[aria-hidden="true"]')).toHaveCount(0);
  await expect(story).toContainText("به ودزمانی خوش اومدی!");
  await expect(story).toContainText("انتخاب تو نشون دهنده بخشی از شخصیتته");
  await expect(story).toContainText("هدف ما فقط فروش لباس نیست!");
  await expect(story).toContainText("بهترین نسخه از استایل خودتو اینجا تجربه کن.");
});

test("mobile viewport fills the device width without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const viewport = page.locator('meta[name="viewport"]');
  await expect(viewport).toHaveAttribute("content", /width=device-width/);
  await expect(viewport).toHaveAttribute("content", /initial-scale=1/);

  const dimensions = await page.evaluate(() => {
    const documentWidth = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        // Carousel cards may sit outside the visible viewport by design, but only
        // inside their own horizontal scroll container. They must not count as
        // document-level overflow.
        return !element.parentElement?.closest('[style*="overflow"], .overflow-x-auto, .overflow-x-scroll');
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === "string" ? element.className.slice(0, 140) : "",
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((element) => element.width > documentWidth + 1 || element.left < -1 || element.right > documentWidth + 1)
      .sort((a, b) => b.width - a.width)
      .slice(0, 8);
    return {
      innerWidth: window.innerWidth,
      documentWidth,
      bodyWidth: document.body.getBoundingClientRect().width,
      scrollWidth: document.documentElement.scrollWidth,
      heroWidth: document.querySelector<HTMLElement>("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی'], section[aria-label='بنر ویژه ودزمانی']")?.getBoundingClientRect().width ?? 0,
      categoriesWidth: document.querySelector("section[aria-labelledby='home-categories']")?.getBoundingClientRect().width ?? 0,
      offenders,
    };
  });

  expect(dimensions.documentWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.bodyWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.scrollWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.documentWidth + 1);
  expect(dimensions.heroWidth).toBeGreaterThan(350);
  expect(dimensions.categoriesWidth).toBeGreaterThan(350);
  expect(dimensions.offenders, JSON.stringify(dimensions.offenders)).toEqual([]);
});

test("homepage product carousel scrolls internally without widening the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");
  const track = page.locator("section[aria-labelledby='home-newest-products'] [dir='rtl']");
  await expect(track).toBeVisible();
  const before = await track.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(before.scrollWidth).toBeGreaterThan(before.clientWidth);
  await track.evaluate((element) => {
    element.scrollTo({ left: -element.scrollWidth, behavior: "instant" });
  });
  const after = await track.evaluate((element) => ({
    scrollLeft: element.scrollLeft,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(after.scrollLeft).toBeLessThan(0);
  // Compare document width with the actual device viewport, not the narrower
  // carousel viewport nested inside the page's horizontal padding.
  expect(after.pageWidth).toBeLessThanOrEqual(after.viewportWidth + 1);
});

test("homepage newest carousel resumes three seconds after the last pointer movement", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const section = page.locator("section[aria-labelledby='home-newest-products']");
  await section.scrollIntoViewIfNeeded();
  const track = section.locator("[dir='rtl']");
  const interactionArea = track.locator("xpath=..");
  await expect(track).toBeVisible();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).not.toBe(0);

  const bounds = await interactionArea.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + 12, bounds!.y + 12);
  await page.waitForTimeout(2400);

  // A later pointer movement restarts the inactivity window.
  await page.mouse.move(bounds!.x + 24, bounds!.y + 12);
  const pausedAt = await track.evaluate((element) => element.scrollLeft);
  await page.waitForTimeout(2500);
  expect(await track.evaluate((element) => element.scrollLeft)).toBeCloseTo(pausedAt, 1);

  await expect.poll(
    async () => Math.abs((await track.evaluate((element) => element.scrollLeft)) - pausedAt),
    { timeout: 1500 },
  ).toBeGreaterThan(0.1);
});

test("hero banner uses supplied VZ artwork and is not a link", async ({ page }) => {
  await page.goto("/fa");
  const hero = page.locator("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی']").first();
  if (await hero.count()) {
    await expect(hero).toBeVisible();
    await expect(hero.locator("img").first()).toBeVisible();
    await expect(hero.locator("a")).toHaveCount(0);
  } else {
    const fallback = page.locator("section[aria-label='بنر ویژه ودزمانی']");
    await expect(fallback).toBeVisible();
    await expect(fallback.locator("img")).toHaveAttribute("src", /vedzmani-banner-vz\.svg/);
    await expect(fallback.locator("a")).toHaveCount(0);
  }
});

test("homepage shows the requested square categories and newest seven products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const categories = page.locator("section[aria-labelledby='home-categories']");
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-right/);
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-2xl/);
  await expect(categories.getByRole("link")).toHaveCount(5);
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);

  const expectedCategories = [
    { name: "دورس", href: "/fa/categories/sweatshirts", placement: "col-span-2" },
    { name: "بافت", href: "/fa/categories/knitwear", placement: "col-span-2" },
    { name: "شلوار", href: "/fa/categories/jeans", placement: "col-span-2" },
    { name: "هودی", href: "/fa/categories/hoodies", placement: "col-start-2" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets", placement: "col-start-4" },
  ];
  for (const [index, category] of expectedCategories.entries()) {
    const link = categories.getByRole("link", { name: category.name, exact: true });
    await expect(link).toHaveAttribute("href", category.href);
    await expect(link.locator("span").first()).toHaveClass(/aspect-square/);
    await expect(link.locator("span").first()).toHaveClass(/rounded-2xl/);
    await expect(categories.locator("li").nth(index)).toHaveClass(new RegExp(category.placement));
  }

  const categoryImage = categories.locator("img").first();
  await expect(categoryImage).toHaveAttribute("src", /\/media\//);
  await expect(categoryImage).not.toHaveAttribute("src", /_next\/image/);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);
  await expect(categories.getByRole("link")).toHaveCount(5);

  const newest = page.locator("section[aria-labelledby='home-newest-products']");
  await expect(newest.getByRole("heading", { name: "جدیدترین‌ها" })).toBeVisible();
  await expect(newest.locator("[dir='rtl'] > ul > li:not([aria-hidden='true'])")).toHaveCount(7);
});

test("joggers category uses the requested Persian label", async ({ page }) => {
  await page.goto("/fa/categories/joggers");
  await expect(page.getByRole("heading", { level: 1, name: "شلوار جاگر" })).toBeVisible();
});

test("theme toggle changes only the mode surfaces and resets to light on reload", async ({ page }) => {
  await page.goto("/fa");
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "حالت تیره" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect.poll(() => html.evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      background: styles.getPropertyValue("--background").trim().toLowerCase(),
      card: styles.getPropertyValue("--card").trim().toLowerCase(),
      muted: styles.getPropertyValue("--muted").trim().toLowerCase(),
      primary: styles.getPropertyValue("--primary").trim().toLowerCase(),
    };
  })).toEqual({
    background: "#090909",
    card: "#101010",
    muted: "#181818",
    primary: "#6a2931",
  });
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "حالت تیره" })).toBeVisible();
});

test("hamburger menu contains the requested categories and support links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");
  await page.getByRole("button", { name: "باز کردن منو" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
  const categories = [
    { name: "دورس" },
    { name: "پیراهن" },
    { name: "تی شرت" },
    { name: "هودی" },
    { name: "کاپشن" },
    { name: "جکت", href: "/fa/categories/jackets" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets" },
    { name: "شلوار جین" },
    { name: "شلوار پارچه ای" },
    { name: "شلوار جاگر" },
    { name: "کتونی" },
    { name: "اکسسوری" },
  ];
  for (const category of categories) {
    const link = dialog.getByRole("link", { name: category.name, exact: true });
    await expect(link).toBeVisible();
    if (category.href) await expect(link).toHaveAttribute("href", category.href);
  }
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(dialog.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("cart icon badge stays current when the initial cart request resolves after add-to-cart", async ({ page }) => {
  let releaseInitialGet!: () => void;
  const initialGet = new Promise<void>((resolve) => {
    releaseInitialGet = resolve;
  });
  let initialGetPending = true;

  await page.route("**/api/cart/", async (route) => {
    if (initialGetPending) {
      initialGetPending = false;
      await initialGet;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 0 }),
    });
  });
  await page.route("**/api/auth/csrf/", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ csrfToken: "e2e-csrf" }) }),
  );
  await page.route("**/api/cart/items/", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 1 }),
    }),
  );

  await page.goto("/fa/products/e2e-hoodie-01");
  const cartUpdated = page.evaluate(
    () => new Promise<void>((resolve) => window.addEventListener("vedzmani:cart-updated", () => resolve(), { once: true })),
  );
  await page.locator("label").filter({ has: page.getByRole("radio", { name: "M" }) }).click();
  await page.getByRole("button", { name: "افزودن به سبد خرید" }).click();
  await cartUpdated;

  // Release the stale initial GET only after the successful mutation event reached the header.
  releaseInitialGet();
  await expect(page.getByRole("link", { name: "سبد خرید، ۱ کالا" })).toBeVisible();
});

test("header remains visible and sticky while scrolling", async ({ page }) => {
  await page.goto("/fa/products");
  const header = page.locator("header").first();
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await expect(header).not.toHaveAttribute("aria-hidden", "true");
});

test("header search opens and blank search does not show products", async ({ page }) => {
  await page.goto("/fa");
  await page.getByRole("button", { name: "جستجوی محصولات" }).click();
  const input = page.getByRole("searchbox", { name: "جستجوی نام یا کد محصول" });
  await expect(input).toBeVisible();
  await expect(page.locator("#navbar-search-results")).toHaveCount(0);
  await expect(page.getByText("جستجوهای اخیر")).toHaveCount(0);
});


test("product actions appear on the product detail gallery, not on homepage cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const firstCard = page.locator("section[aria-labelledby='home-newest-products'] li").first();
  const productLink = firstCard.locator("a[href*='/products/']").first();
  await expect(productLink).toBeVisible();
  await expect(firstCard.getByRole("button", { name: /علاقه‌مندی‌ها|اشتراک‌گذاری محصول/ })).toHaveCount(0);

  const href = await productLink.getAttribute("href");
  expect(href).toBeTruthy();
  await page.goto(href!);
  await expect(page.getByRole("button", { name: "افزودن به علاقه‌مندی‌ها" })).toBeVisible();
  await expect(page.getByRole("button", { name: "اشتراک‌گذاری محصول" })).toBeVisible();
});

));
  await expect(page.getByRole("link", { name: `انتخاب رنگ ${secondColor.name}` })).toHaveAttribute("aria-current", "true");

  await page.goto(`/fa/products/${encodeURIComponent(product!.slug)}/${encodeURIComponent(secondColor.slug)}`);
  await expect(page).toHaveURL(new RegExp(`/fa/products/${product!.slug}\\?color=${encodeURIComponent(secondColor.slug)}import { expect, test } from "./fixtures";

test("storefront uses Persian RTL and the header contains only the agreed links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa/about");
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  for (const removed of ["تماس با ما", "بازگشت کالا", "پروفایل", "سبد خرید"]) {
    await expect(nav.getByRole("link", { name: removed })).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "حساب کاربری" })).toBeVisible();
});

test("About page shows the provisional brand story in a readable contrasting card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa/about");

  const story = page.getByRole("region", { name: "داستان ودزمانی" });
  await expect(story).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "درباره ما" })).toBeVisible();
  await expect(story.locator("p")).toHaveCount(6);
  await expect(story).toHaveClass(/bg-muted\/70/);
  await expect(story).toHaveClass(/rounded-3xl/);
  const storyText = story.locator("div.space-y-6");
  await expect(storyText).toHaveClass(/text-center/);
  await expect(storyText).toHaveClass(/text-lg/);
  await expect(storyText).toHaveClass(/leading-9/);

  const heading = page.getByRole("heading", { level: 1, name: "درباره ما" });
  await expect(heading).toHaveAttribute("dir", "ltr");
  const headingDotGroups = heading.locator("> span[aria-hidden='true']");
  await expect(headingDotGroups).toHaveCount(2);
  await expect(headingDotGroups.nth(0).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(1).locator("> span")).toHaveCount(3);
  await expect(headingDotGroups.nth(0).locator("> span").nth(0)).toHaveClass(/h-1 w-1/);
  await expect(headingDotGroups.nth(0).locator("> span").nth(2)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(0)).toHaveClass(/h-2 w-2/);
  await expect(headingDotGroups.nth(1).locator("> span").nth(2)).toHaveClass(/h-1 w-1/);
  await expect(page.locator(".about-dot-accent")).toHaveCount(0);
  await expect(story.locator('[aria-hidden="true"]')).toHaveCount(0);
  await expect(story).toContainText("به ودزمانی خوش اومدی!");
  await expect(story).toContainText("انتخاب تو نشون دهنده بخشی از شخصیتته");
  await expect(story).toContainText("هدف ما فقط فروش لباس نیست!");
  await expect(story).toContainText("بهترین نسخه از استایل خودتو اینجا تجربه کن.");
});

test("mobile viewport fills the device width without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const viewport = page.locator('meta[name="viewport"]');
  await expect(viewport).toHaveAttribute("content", /width=device-width/);
  await expect(viewport).toHaveAttribute("content", /initial-scale=1/);

  const dimensions = await page.evaluate(() => {
    const documentWidth = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        // Carousel cards may sit outside the visible viewport by design, but only
        // inside their own horizontal scroll container. They must not count as
        // document-level overflow.
        return !element.parentElement?.closest('[style*="overflow"], .overflow-x-auto, .overflow-x-scroll');
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === "string" ? element.className.slice(0, 140) : "",
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((element) => element.width > documentWidth + 1 || element.left < -1 || element.right > documentWidth + 1)
      .sort((a, b) => b.width - a.width)
      .slice(0, 8);
    return {
      innerWidth: window.innerWidth,
      documentWidth,
      bodyWidth: document.body.getBoundingClientRect().width,
      scrollWidth: document.documentElement.scrollWidth,
      heroWidth: document.querySelector<HTMLElement>("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی'], section[aria-label='بنر ویژه ودزمانی']")?.getBoundingClientRect().width ?? 0,
      categoriesWidth: document.querySelector("section[aria-labelledby='home-categories']")?.getBoundingClientRect().width ?? 0,
      offenders,
    };
  });

  expect(dimensions.documentWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.bodyWidth).toBeGreaterThanOrEqual(389);
  expect(dimensions.scrollWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.documentWidth + 1);
  expect(dimensions.heroWidth).toBeGreaterThan(350);
  expect(dimensions.categoriesWidth).toBeGreaterThan(350);
  expect(dimensions.offenders, JSON.stringify(dimensions.offenders)).toEqual([]);
});

test("homepage product carousel scrolls internally without widening the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");
  const track = page.locator("section[aria-labelledby='home-newest-products'] [dir='rtl']");
  await expect(track).toBeVisible();
  const before = await track.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(before.scrollWidth).toBeGreaterThan(before.clientWidth);
  await track.evaluate((element) => {
    element.scrollTo({ left: -element.scrollWidth, behavior: "instant" });
  });
  const after = await track.evaluate((element) => ({
    scrollLeft: element.scrollLeft,
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(after.scrollLeft).toBeLessThan(0);
  // Compare document width with the actual device viewport, not the narrower
  // carousel viewport nested inside the page's horizontal padding.
  expect(after.pageWidth).toBeLessThanOrEqual(after.viewportWidth + 1);
});

test("homepage newest carousel resumes three seconds after the last pointer movement", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const section = page.locator("section[aria-labelledby='home-newest-products']");
  await section.scrollIntoViewIfNeeded();
  const track = section.locator("[dir='rtl']");
  const interactionArea = track.locator("xpath=..");
  await expect(track).toBeVisible();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).not.toBe(0);

  const bounds = await interactionArea.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + 12, bounds!.y + 12);
  await page.waitForTimeout(2400);

  // A later pointer movement restarts the inactivity window.
  await page.mouse.move(bounds!.x + 24, bounds!.y + 12);
  const pausedAt = await track.evaluate((element) => element.scrollLeft);
  await page.waitForTimeout(2500);
  expect(await track.evaluate((element) => element.scrollLeft)).toBeCloseTo(pausedAt, 1);

  await expect.poll(
    async () => Math.abs((await track.evaluate((element) => element.scrollLeft)) - pausedAt),
    { timeout: 1500 },
  ).toBeGreaterThan(0.1);
});

test("hero banner uses supplied VZ artwork and is not a link", async ({ page }) => {
  await page.goto("/fa");
  const hero = page.locator("section[aria-roledescription='carousel'], section[aria-label='بنرهای ویژه ودزمانی']").first();
  if (await hero.count()) {
    await expect(hero).toBeVisible();
    await expect(hero.locator("img").first()).toBeVisible();
    await expect(hero.locator("a")).toHaveCount(0);
  } else {
    const fallback = page.locator("section[aria-label='بنر ویژه ودزمانی']");
    await expect(fallback).toBeVisible();
    await expect(fallback.locator("img")).toHaveAttribute("src", /vedzmani-banner-vz\.svg/);
    await expect(fallback.locator("a")).toHaveCount(0);
  }
});

test("homepage shows the requested square categories and newest seven products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fa");

  const categories = page.locator("section[aria-labelledby='home-categories']");
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-right/);
  await expect(categories.getByRole("heading", { name: "دسته‌بندی‌ها" })).toHaveClass(/text-2xl/);
  await expect(categories.getByRole("link")).toHaveCount(5);
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);

  const expectedCategories = [
    { name: "دورس", href: "/fa/categories/sweatshirts", placement: "col-span-2" },
    { name: "بافت", href: "/fa/categories/knitwear", placement: "col-span-2" },
    { name: "شلوار", href: "/fa/categories/jeans", placement: "col-span-2" },
    { name: "هودی", href: "/fa/categories/hoodies", placement: "col-start-2" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets", placement: "col-start-4" },
  ];
  for (const [index, category] of expectedCategories.entries()) {
    const link = categories.getByRole("link", { name: category.name, exact: true });
    await expect(link).toHaveAttribute("href", category.href);
    await expect(link.locator("span").first()).toHaveClass(/aspect-square/);
    await expect(link.locator("span").first()).toHaveClass(/rounded-2xl/);
    await expect(categories.locator("li").nth(index)).toHaveClass(new RegExp(category.placement));
  }

  const categoryImage = categories.locator("img").first();
  await expect(categoryImage).toHaveAttribute("src", /\/media\//);
  await expect(categoryImage).not.toHaveAttribute("src", /_next\/image/);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(categories.locator("ul")).toHaveClass(/grid-cols-6/);
  await expect(categories.getByRole("link")).toHaveCount(5);

  const newest = page.locator("section[aria-labelledby='home-newest-products']");
  await expect(newest.getByRole("heading", { name: "جدیدترین‌ها" })).toBeVisible();
  await expect(newest.locator("[dir='rtl'] > ul > li:not([aria-hidden='true'])")).toHaveCount(7);
});

test("joggers category uses the requested Persian label", async ({ page }) => {
  await page.goto("/fa/categories/joggers");
  await expect(page.getByRole("heading", { level: 1, name: "شلوار جاگر" })).toBeVisible();
});

test("theme toggle changes only the mode surfaces and resets to light on reload", async ({ page }) => {
  await page.goto("/fa");
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "حالت تیره" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect.poll(() => html.evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      background: styles.getPropertyValue("--background").trim().toLowerCase(),
      card: styles.getPropertyValue("--card").trim().toLowerCase(),
      muted: styles.getPropertyValue("--muted").trim().toLowerCase(),
      primary: styles.getPropertyValue("--primary").trim().toLowerCase(),
    };
  })).toEqual({
    background: "#090909",
    card: "#101010",
    muted: "#181818",
    primary: "#6a2931",
  });
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "حالت تیره" })).toBeVisible();
});

test("hamburger menu contains the requested categories and support links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");
  await page.getByRole("button", { name: "باز کردن منو" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("summary").filter({ hasText: "دسته‌بندی‌ها" }).click();
  const categories = [
    { name: "دورس" },
    { name: "پیراهن" },
    { name: "تی شرت" },
    { name: "هودی" },
    { name: "کاپشن" },
    { name: "جکت", href: "/fa/categories/jackets" },
    { name: "جکت چرم", href: "/fa/categories/leather-jackets" },
    { name: "شلوار جین" },
    { name: "شلوار پارچه ای" },
    { name: "شلوار جاگر" },
    { name: "کتونی" },
    { name: "اکسسوری" },
  ];
  for (const category of categories) {
    const link = dialog.getByRole("link", { name: category.name, exact: true });
    await expect(link).toBeVisible();
    if (category.href) await expect(link).toHaveAttribute("href", category.href);
  }
  for (const name of ["همه محصولات", "درباره ما", "سوالات متداول", "پشتیبانی"]) {
    await expect(dialog.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("cart icon badge stays current when the initial cart request resolves after add-to-cart", async ({ page }) => {
  let releaseInitialGet!: () => void;
  const initialGet = new Promise<void>((resolve) => {
    releaseInitialGet = resolve;
  });
  let initialGetPending = true;

  await page.route("**/api/cart/", async (route) => {
    if (initialGetPending) {
      initialGetPending = false;
      await initialGet;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 0 }),
    });
  });
  await page.route("**/api/auth/csrf/", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ csrfToken: "e2e-csrf" }) }),
  );
  await page.route("**/api/cart/items/", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ item_count: 1 }),
    }),
  );

  await page.goto("/fa/products/e2e-hoodie-01");
  const cartUpdated = page.evaluate(
    () => new Promise<void>((resolve) => window.addEventListener("vedzmani:cart-updated", () => resolve(), { once: true })),
  );
  await page.locator("label").filter({ has: page.getByRole("radio", { name: "M" }) }).click();
  await page.getByRole("button", { name: "افزودن به سبد خرید" }).click();
  await cartUpdated;

  // Release the stale initial GET only after the successful mutation event reached the header.
  releaseInitialGet();
  await expect(page.getByRole("link", { name: "سبد خرید، ۱ کالا" })).toBeVisible();
});

test("header remains visible and sticky while scrolling", async ({ page }) => {
  await page.goto("/fa/products");
  const header = page.locator("header").first();
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(header).toBeVisible();
  await expect(header).toHaveClass(/sticky/);
  await expect(header).not.toHaveAttribute("aria-hidden", "true");
});

test("header search opens and blank search does not show products", async ({ page }) => {
  await page.goto("/fa");
  await page.getByRole("button", { name: "جستجوی محصولات" }).click();
  const input = page.getByRole("searchbox", { name: "جستجوی نام یا کد محصول" });
  await expect(input).toBeVisible();
  await expect(page.locator("#navbar-search-results")).toHaveCount(0);
  await expect(page.getByText("جستجوهای اخیر")).toHaveCount(0);
});


test("product actions appear on the product detail gallery, not on homepage cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/fa");

  const firstCard = page.locator("section[aria-labelledby='home-newest-products'] li").first();
  const productLink = firstCard.locator("a[href*='/products/']").first();
  await expect(productLink).toBeVisible();
  await expect(firstCard.getByRole("button", { name: /علاقه‌مندی‌ها|اشتراک‌گذاری محصول/ })).toHaveCount(0);

  const href = await productLink.getAttribute("href");
  expect(href).toBeTruthy();
  await page.goto(href!);
  await expect(page.getByRole("button", { name: "افزودن به علاقه‌مندی‌ها" })).toBeVisible();
  await expect(page.getByRole("button", { name: "اشتراک‌گذاری محصول" })).toBeVisible();
});

));
  await expect(page.getByRole("link", { name: `انتخاب رنگ ${secondColor.name}` })).toHaveAttribute("aria-current", "true");
});

test("homepage product shelves do not repeat products across the page", async ({ page }) => {
  await page.goto("/fa");

  const productSlugs = await page.locator("main section").evaluateAll((sections) =>
    sections.flatMap((section) =>
      Array.from(section.querySelectorAll("li"))
        .map((item) => {
          const link = item.querySelector("a[href*='/products/']");
          if (!link) return "";
          const url = new URL((link as HTMLAnchorElement).href);
          return url.pathname.split("/products/")[1]?.split("/")[0] ?? "";
        })
        .filter(Boolean),
    ),
  );

  await expect(page.locator("main section li[inert], main section li[aria-hidden='true']")).toHaveCount(0);
  const productCards = page.locator("main li:has(a[href*='/products/'])");
  const productCardLinks = productCards.locator("a[href*='/products/']");
  await expect(productCardLinks).toHaveCount(await productCards.count());
  const invalidProductLinks = await productCardLinks.evaluateAll((links) => links
    .map(link => new URL((link as HTMLAnchorElement).href))
    .filter(url => {
      const slug = url.pathname.split("/products/")[1]?.split("/")[0] ?? "";
      return !slug || slug === "undefined" || slug === "null";
    })
    .map(url => url.href));
  expect(invalidProductLinks).toEqual([]);
  expect(productSlugs.length).toBeGreaterThan(0);
  expect(
    new Set(productSlugs).size,
    `Repeated products across homepage shelves: ${productSlugs.join(", ")}`,
  ).toBe(productSlugs.length);
});


test("homepage category shelves show each eligible category product once without cross-shelf repeats", async ({ page }) => {
  await page.goto("/fa");

  const seenHomepageSlugs = new Set<string>();
  for (const sectionId of ["home-discounted-products", "home-newest-products"]) {
    const initialSlugs = await page.locator(`section[aria-labelledby="${sectionId}"] li a[href*='/products/']`).evaluateAll((links) =>
      links.map((link) => {
        const url = new URL((link as HTMLAnchorElement).href);
        return url.pathname.split("/products/")[1]?.split("/")[0] ?? "";
      }).filter(Boolean),
    );
    for (const productSlug of initialSlugs) seenHomepageSlugs.add(productSlug);
  }

  for (const slug of ["sweatshirts", "knitwear", "jeans", "hoodies", "leather-jackets"]) {
    const expected = new Map<number, string>();
    let pageNumber = 1;
    let pageCount = 1;

    while (pageNumber <= pageCount) {
      const response = await page.request.get(
        `/api/catalog/products/?category=${slug}&page_size=60&page=${pageNumber}`,
      );
      expect(response.ok(), `Catalog request failed for ${slug}`).toBeTruthy();
      const body = await response.json() as {
        count: number;
        results: { id: number; slug: string }[];
      };
      for (const product of body.results) {
        if (!expected.has(product.id)) expected.set(product.id, product.slug);
      }
      pageCount = Math.ceil(body.count / 60);
      pageNumber += 1;
    }

    const expectedVisible = [...expected.values()].filter((productSlug) => !seenHomepageSlugs.has(productSlug));
    const shelf = page.locator(`section[aria-labelledby="home-category-${slug}"]`);
    if (expectedVisible.length === 0) {
      await expect(shelf).toHaveCount(0);
      continue;
    }

    await expect(shelf).toBeVisible();
    // Every visible product card must be a real, interactive card. No visual-only clones.
    await expect(shelf.locator("li[inert], li[aria-hidden='true']")).toHaveCount(0);
    const actualSlugs = await shelf.locator("li").evaluateAll((items) =>
      items.map((item) => {
        const link = item.querySelector("a[href*='/products/']");
        if (!link) return "";
        const url = new URL((link as HTMLAnchorElement).href);
        return url.pathname.split("/products/")[1]?.split("/")[0] ?? "";
      }).filter(Boolean),
    );
    expect(await shelf.locator("li").count(), `Every card in ${slug} must have a product link`).toBe(actualSlugs.length);
    expect(new Set(actualSlugs).size, `Duplicate cards in ${slug}`).toBe(actualSlugs.length);
    expect(new Set(actualSlugs)).toEqual(new Set(expectedVisible));
    for (const productSlug of actualSlugs) seenHomepageSlugs.add(productSlug);
  }
});
