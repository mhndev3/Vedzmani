import { expect, test } from "./fixtures";

test("product detail color switching updates canonical query state and legacy variant URLs redirect", async ({ page }) => {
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
  await expect(page).toHaveURL(new RegExp(`/fa/products/${product!.slug}\\?color=${encodeURIComponent(secondColor.slug)}$`));
  await expect(page.getByRole("link", { name: `انتخاب رنگ ${secondColor.name}` })).toHaveAttribute("aria-current", "true");

  await page.goto(`/fa/products/${encodeURIComponent(product!.slug)}/${encodeURIComponent(secondColor.slug)}`);
  await expect(page).toHaveURL(new RegExp(`/fa/products/${product!.slug}\\?color=${encodeURIComponent(secondColor.slug)}$`));
  await expect(page.getByRole("link", { name: `انتخاب رنگ ${secondColor.name}` })).toHaveAttribute("aria-current", "true");
});
