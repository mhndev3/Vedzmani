"use client";

import { useState, type FormEvent } from "react";
import { apiRequest, apiUploadRequest, BrowserApiError } from "@/lib/browser-api";

type ProductField = { key: string; label: string; type: "text" | "number"; unit: string; required: boolean };
type MeasurementTemplate = { name: string; unit: string };
type MeasurementDraft = { key: string; name: string; value: string; unit: string };
type Category = { id: number; name: string; is_active: boolean; product_fields: ProductField[]; measurement_fields: MeasurementTemplate[]; sizes: number[] };
type Collection = { id: number; name: string; is_active: boolean };
type Size = { id: number; code: string; label: string; position: number };
type Product = {
  id: number; product_code: string | null; name: string; slug: string; description: string;
  attributes: Record<string, string>;
  price: string; sale_price: string | null; category: number; collections: number[]; is_active: boolean;
  colors: { id: number; name: string; slug: string }[];
};
type ColorDraft = {
  key: number; name: string; hex_color: string;
  sizes: { size: number; stock_quantity: string; measurements: MeasurementDraft[] }[];
  imageFiles: { file: File; previewUrl: string }[];
};

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary";
const primary = "rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const secondary = "rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";

function errorMessage(error: unknown) {
  if (error instanceof BrowserApiError && (error.status === 401 || error.status === 403)) {
    return "برای ساخت محصول و ثبت موجودی، مجوز کافی ندارید.";
  }
  if (error instanceof BrowserApiError && error.status === 400) {
    return "بعضی اطلاعات محصول معتبر نیست یا رنگ و سایز تکراری انتخاب شده است. موارد فرم را بررسی کنید.";
  }
  if (error instanceof BrowserApiError && error.status === 0) return "ارتباط با سرور برقرار نشد.";
  return "ساخت محصول انجام نشد. اطلاعات را بررسی کنید و دوباره تلاش کنید.";
}

export default function CreateProductWithVariantsForm({
  categories,
  collections,
  sizes,
  onCancel,
  onCreated,
}: {
  categories: Category[];
  collections: Collection[];
  sizes: Size[];
  onCancel: () => void;
  onCreated: (product: Product, imagesUploaded: boolean) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [discountPercent, setDiscountPercent] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [collectionIds, setCollectionIds] = useState<number[]>([]);
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [colors, setColors] = useState<ColorDraft[]>([
    { key: 1, name: "", hex_color: "#000000", sizes: [], imageFiles: [] },
  ]);
  const [nextKey, setNextKey] = useState(2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [customSizeLabel, setCustomSizeLabel] = useState("");
  const [customSizes, setCustomSizes] = useState<(Size & { categoryId: number })[]>([]);
  const [creatingSize, setCreatingSize] = useState(false);
  const selectedCategory = categories.find(item => item.id === Number(categoryId));
  const categorySizes = selectedCategory ? [...sizes, ...customSizes].filter(size => selectedCategory.sizes.includes(size.id) || customSizes.some(custom => custom.id === size.id && custom.categoryId === selectedCategory.id)) : [];
  const numericPrice = Number(price);
  const numericDiscount = Number(discountPercent || "0");
  const previewSalePrice = price && discountPercent && Number.isFinite(numericPrice) && Number.isFinite(numericDiscount)
    ? Math.round(numericPrice * (100 - numericDiscount) / 100)
    : null;
  const totalInitialStock = colors.reduce(
    (total, color) => total + color.sizes.reduce((subtotal, item) => subtotal + (Number(item.stock_quantity) || 0), 0),
    0,
  );

  function updateColor(index: number, patch: Partial<ColorDraft>) {
    setColors(current => current.map((color, i) => i === index ? { ...color, ...patch } : color));
  }

  function toggleSize(index: number, sizeId: number, checked: boolean) {
    setColors(current => current.map((color, i) => {
      if (i !== index) return color;
      return {
        ...color,
        sizes: checked
          ? [...color.sizes, {
              size: sizeId,
              stock_quantity: "0",
              measurements: (selectedCategory?.measurement_fields ?? []).map((item, fieldIndex) => ({
                key: String(sizeId) + "-" + String(Date.now()) + "-" + String(fieldIndex), name: item.name, value: "", unit: item.unit,
              })),
            }]
          : color.sizes.filter(item => item.size !== sizeId),
      };
    }));
  }

  function updateSizeStock(colorIndex: number, sizeId: number, stockQuantity: string) {
    setColors(current => current.map((color, index) => index !== colorIndex ? color : {
      ...color,
      sizes: color.sizes.map(item => item.size === sizeId ? { ...item, stock_quantity: stockQuantity } : item),
    }));
  }

  function adjustSizeStock(colorIndex: number, sizeId: number, delta: number) {
    setColors(current => current.map((color, index) => index !== colorIndex ? color : {
      ...color,
      sizes: color.sizes.map(item => {
        if (item.size !== sizeId) return item;
        const currentValue = Number(item.stock_quantity);
        const safeCurrent = Number.isInteger(currentValue) ? currentValue : 0;
        const nextValue = Math.max(0, Math.min(2147483647, safeCurrent + delta));
        return { ...item, stock_quantity: String(nextValue) };
      }),
    }));
  }

  function updateMeasurement(colorIndex: number, sizeId: number, key: string, patch: Partial<MeasurementDraft>) {
    setColors(current => current.map((color, index) => index !== colorIndex ? color : {
      ...color,
      sizes: color.sizes.map(item => item.size !== sizeId ? item : {
        ...item, measurements: item.measurements.map(row => row.key === key ? { ...row, ...patch } : row),
      }),
    }));
  }

  function addMeasurement(colorIndex: number, sizeId: number) {
    setColors(current => current.map((color, index) => index !== colorIndex ? color : {
      ...color,
      sizes: color.sizes.map(item => item.size !== sizeId ? item : {
        ...item, measurements: [...item.measurements, { key: "custom-" + sizeId + "-" + Date.now(), name: "", value: "", unit: "" }],
      }),
    }));
  }

  function removeMeasurement(colorIndex: number, sizeId: number, key: string) {
    setColors(current => current.map((color, index) => index !== colorIndex ? color : {
      ...color,
      sizes: color.sizes.map(item => item.size !== sizeId ? item : {
        ...item, measurements: item.measurements.filter(row => row.key !== key),
      }),
    }));
  }

  function setColorImages(colorIndex: number, files: File[]) {
    const additions = files.map(file => ({ file, previewUrl: URL.createObjectURL(file) }));
    setColors(current => current.map((color, index) => index === colorIndex
      ? { ...color, imageFiles: [...color.imageFiles, ...additions] }
      : color));
  }

  function moveColorImage(colorIndex: number, imageIndex: number, delta: number) {
    setColors(current => current.map((color, index) => {
      if (index !== colorIndex) return color;
      const target = imageIndex + delta;
      if (target < 0 || target >= color.imageFiles.length) return color;
      const imageFiles = [...color.imageFiles];
      [imageFiles[imageIndex], imageFiles[target]] = [imageFiles[target], imageFiles[imageIndex]];
      return { ...color, imageFiles };
    }));
  }

  function removeColorImage(colorIndex: number, imageIndex: number) {
    setColors(current => current.map((color, index) => {
      if (index !== colorIndex) return color;
      URL.revokeObjectURL(color.imageFiles[imageIndex].previewUrl);
      return { ...color, imageFiles: color.imageFiles.filter((_, fileIndex) => fileIndex !== imageIndex) };
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (discountPercent.trim() !== "" && (!Number.isFinite(numericDiscount) || numericDiscount < 0 || numericDiscount > 99.99)) {
      setError("درصد تخفیف باید بین صفر تا ۹۹٫۹۹ باشد.");
      return;
    }
    if (previewSalePrice !== null && previewSalePrice < 1) {
      setError("قیمت پس از تخفیف باید حداقل یک تومان باشد.");
      return;
    }
    if (!categoryId) {
      setError("دسته‌بندی محصول را انتخاب کنید.");
      return;
    }
    if (colors.length === 0 || colors.some(color => !color.name.trim() || color.sizes.length === 0)) {
      setError("برای هر رنگ، نام و دست‌کم یک سایز انتخاب کنید.");
      return;
    }
    if (colors.some(color => color.sizes.some(item =>
      !/^\d+$/.test(item.stock_quantity) || Number(item.stock_quantity) > 2147483647
    ))) {
      setError("موجودی هر سایز باید یک عدد صحیح بین صفر و ۲٬۱۴۷٬۴۸۳٬۶۴۷ باشد.");
      return;
    }
    const imageFiles = colors.flatMap(color => color.imageFiles.map(item => item.file));
    if (imageFiles.length > 20 || imageFiles.some(file => file.size <= 0 || file.size > 8 * 1024 * 1024) ||
      imageFiles.reduce((total, file) => total + file.size, 0) > 24 * 1024 * 1024) {
      setError("حداکثر ۲۰ تصویر، هر تصویر تا ۸ مگابایت و مجموع تصاویر تا ۲۴ مگابایت مجاز است.");
      return;
    }
    setSaving(true);
    try {
      const workspace = {
        name: name.trim(),
        description,
        price,
        discount_percent: discountPercent.trim() === "" ? 0 : Number(discountPercent),
        category: Number(categoryId),
        collections: collectionIds,
        attributes: Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, value.trim() === "//" ? "" : value.trim()])),
        colors: colors.map(color => ({
          name: color.name.trim(),
          hex_color: color.hex_color,
          image_count: color.imageFiles.length,
          sizes: color.sizes.map(item => ({
            size: item.size,
            stock_quantity: Number(item.stock_quantity),
            measurements: item.measurements.filter(row => row.name.trim() && row.value.trim()).map(({ name, value, unit }) => ({ name: name.trim(), value: value.trim(), unit: unit.trim() })),
          })),
        })),
      };
      const body = new FormData();
      body.append("workspace", JSON.stringify(workspace));
      colors.forEach((color, colorIndex) => {
        color.imageFiles.forEach((image, imageIndex) => {
          body.append(`image_${colorIndex}_${imageIndex}`, image.file, image.file.name);
        });
      });
      const product = await apiUploadRequest<Product>("/api/admin/catalog/products/create-with-variants/", body);
      await onCreated(product, true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-7 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">ساخت محصول با رنگ‌ها و سایزها</h2>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">محصول، رنگ‌ها و سایزها یکجا ساخته می‌شوند. برای هر سایز موجودی را وارد کنید؛ کدهای داخلی خودکار ساخته می‌شوند.</p>
        </div>
        <button type="button" className={secondary} onClick={onCancel}>انصراف</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">نام محصول<input required maxLength={200} value={name} onChange={event => setName(event.target.value)} className={field} /></label>
        <label className="text-sm">دسته‌بندی<select required value={categoryId} onChange={event => {
          const nextId = Number(event.target.value);
          setCategoryId(event.target.value);
          const nextCategory = categories.find(item => item.id === nextId);
          setAttributes(old => Object.fromEntries((nextCategory?.product_fields ?? []).map(definition => [definition.key, old[definition.key] ?? ""])));
          setColors(current => current.map(color => ({ ...color, sizes: [] })));
        }} className={field}><option value="">انتخاب دسته‌بندی</option>{categories.filter(item => item.is_active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-sm">قیمت اصلی (تومان)<input required type="number" min="1" step="1" value={price} onChange={event => setPrice(event.target.value)} className={field} dir="ltr" /></label>
        <label className="text-sm">درصد تخفیف (اختیاری)<input type="number" min="0" max="99.99" step="0.01" value={discountPercent} onChange={event => setDiscountPercent(event.target.value)} className={field} dir="ltr" placeholder="مثلاً ۲۰" /></label>
        <label className="text-sm sm:col-span-2 lg:col-span-1">توضیحات<textarea value={description} onChange={event => setDescription(event.target.value)} rows={2} className={field} /></label>
      </div>

      {previewSalePrice !== null && numericDiscount > 0 && price && (
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
          <p className="text-xs text-muted-foreground">پیش‌نمایش قیمت با تخفیف؛ مبلغ نهایی در سرور محاسبه می‌شود.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground line-through">{numericPrice.toLocaleString("fa-IR")} تومان</span>
            <strong className="text-lg">{previewSalePrice.toLocaleString("fa-IR")} تومان</strong>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold">{numericDiscount.toLocaleString("fa-IR")}٪ تخفیف</span>
          </div>
        </div>
      )}

      {(selectedCategory?.product_fields ?? []).length > 0 && (
        <section className="mt-5 rounded-xl border border-border p-4">
          <h3 className="font-semibold">مشخصات اختصاصی این دسته‌بندی</h3>
          <p className="mt-1 text-xs text-muted-foreground">فقط فیلدهای تعریف‌شده برای «{selectedCategory?.name}» نمایش داده می‌شوند.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {selectedCategory?.product_fields.map(definition => (
              <label key={definition.key} className="text-sm">
                {definition.label}{definition.unit ? ` (${definition.unit})` : ""}{definition.required ? " *" : ""}
                <input
                  type={definition.type === "number" ? "number" : "text"}
                  step={definition.type === "number" ? "any" : undefined}
                  required={definition.required}
                  value={attributes[definition.key] ?? ""}
                  onChange={event => setAttributes(old => ({ ...old, [definition.key]: event.target.value }))}
                  className={field}
                />
              </label>
            ))}
          </div>
        </section>
      )}

      <div className="mt-4">
        <p className="mb-2 text-sm font-medium">مجموعه‌ها</p>
        <div className="flex flex-wrap gap-2">
          {collections.filter(item => item.is_active).map(item => (
            <label key={item.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <input type="checkbox" checked={collectionIds.includes(item.id)} onChange={event => setCollectionIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} />
              {item.name}
            </label>
          ))}
        </div>
      </div>

      <section className="mt-6 border-t border-border pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-bold">رنگ‌های محصول</h3><p className="mt-1 text-xs text-muted-foreground">برای هر رنگ یک کارت مستقل با کد عددی خودکار ساخته می‌شود.</p></div>
          <button type="button" className={secondary} onClick={() => { setColors(current => [...current, { key: nextKey, name: "", hex_color: "#000000", sizes: [], imageFiles: [] }]); setNextKey(value => value + 1); }}>＋ افزودن رنگ</button>
        </div>
        <div className="space-y-4">
          {colors.map((color, index) => (
            <section key={color.key} className="rounded-xl border border-border p-4">
              <div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-sm font-semibold">رنگ {index + 1}</h4>{colors.length > 1 && <button type="button" className={secondary} onClick={() => setColors(current => current.filter(item => item.key !== color.key))}>حذف رنگ</button>}</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">نام رنگ<input required maxLength={60} value={color.name} onChange={event => updateColor(index, { name: event.target.value })} className={field} placeholder="مثلاً آبی آسمانی" /></label>
                <label className="text-sm">کد رنگ<input type="color" value={color.hex_color} onChange={event => updateColor(index, { hex_color: event.target.value })} className={field + " h-11 p-1"} dir="ltr" /></label>
              </div>
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium">سایزهای این رنگ</p>
                {selectedCategory && (
                  <div className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border p-3">
                    <label className="min-w-[160px] flex-1 text-xs">افزودن سایز دلخواه
                      <input value={customSizeLabel} maxLength={40} onChange={event => setCustomSizeLabel(event.target.value)} className={field} placeholder="مثلاً 3XL یا ۴۶" />
                    </label>
                    <button type="button" className={secondary} disabled={creatingSize || !customSizeLabel.trim()} onClick={async () => {
                      const label = customSizeLabel.trim();
                      if (!label || !selectedCategory) return;
                      if ([...sizes, ...customSizes].some(size => size.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
                        setError("این سایز از قبل در فهرست وجود دارد.");
                        return;
                      }
                      setCreatingSize(true);
                      setError("");
                      try {
                        const created = await apiRequest<Size>("POST", "/api/admin/catalog/sizes/", { label, position: Math.max(-1, ...sizes.map(size => size.position), ...customSizes.map(size => size.position)) + 1 });
                        await apiRequest("PATCH", `/api/admin/catalog/categories/${selectedCategory.id}/`, { size_ids: [...selectedCategory.sizes, created.id] });
                        setCustomSizes(current => [...current, { ...created, categoryId: selectedCategory.id }]);
                        setCustomSizeLabel("");
                      } catch (e) {
                        setError(errorMessage(e));
                      } finally {
                        setCreatingSize(false);
                      }
                    }}>{creatingSize ? "در حال افزودن…" : "＋ افزودن سایز"}</button>
                  </div>
                )}
                {!selectedCategory ? <p className="text-xs text-muted-foreground">ابتدا دسته‌بندی محصول را انتخاب کنید تا سایزهای همان دسته‌بندی نمایش داده شوند.</p> :
                  categorySizes.length === 0 ? <p className="text-xs text-muted-foreground">برای این دسته‌بندی هنوز سایزی تعریف نشده است؛ از مدیریت دسته‌بندی‌ها سایزهای مجاز را انتخاب کنید.</p> :
                  <div className="space-y-2">
                    {categorySizes.map(size => {
                      const selectedSize = color.sizes.find(item => item.size === size.id);
                      return <div key={size.id} className="w-full rounded-xl border border-border p-4">
                        <label className="flex w-full cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
                          <span>{size.label}</span>
                          <input type="checkbox" checked={Boolean(selectedSize)} onChange={event => toggleSize(index, size.id, event.target.checked)} />
                        </label>
                        {selectedSize && <div className="mt-4 space-y-4 border-t border-border pt-4">
                          <div className="block text-xs text-muted-foreground">
                            <span className="mb-1 block">موجودی اولیه این سایز</span>
                            <div className="flex items-center gap-2">
                              <button type="button" aria-label={`کاهش موجودی سایز ${size.label}`} className={secondary + " min-w-10"} disabled={Number(selectedSize.stock_quantity) <= 0} onClick={() => adjustSizeStock(index, size.id, -1)}>−</button>
                              <input aria-label={`موجودی سایز ${size.label}`} type="number" min="0" max="2147483647" step="1" required value={selectedSize.stock_quantity}
                                onChange={event => updateSizeStock(index, size.id, event.target.value)} className={field + " mt-0 text-center"} dir="ltr" />
                              <button type="button" aria-label={`افزایش موجودی سایز ${size.label}`} className={secondary + " min-w-10"} disabled={Number(selectedSize.stock_quantity) >= 2147483647} onClick={() => adjustSizeStock(index, size.id, 1)}>＋</button>
                            </div>
                          </div>
                          {selectedSize.measurements.length > 0 && <div className="space-y-3">
                            <h5 className="text-sm font-semibold">اندازه‌های این سایز</h5>
                            {selectedSize.measurements.map(row => <div key={row.key} className="grid w-full gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,140px)_auto]">
                              <label className="min-w-0 text-xs">نام اندازه<input value={row.name} onChange={event => updateMeasurement(index, size.id, row.key, { name: event.target.value })} className={field} placeholder="مثلاً دور کمر" /></label>
                              <label className="min-w-0 text-xs">مقدار<input value={row.value} onChange={event => updateMeasurement(index, size.id, row.key, { value: event.target.value })} className={field} placeholder="مثلاً ۸۰ یا کش" /></label>
                              <label className="min-w-0 text-xs">واحد (اختیاری)<input value={row.unit} onChange={event => updateMeasurement(index, size.id, row.key, { unit: event.target.value })} className={field} placeholder="سانتی‌متر" /></label>
                              <div className="flex items-end"><button type="button" className={secondary} onClick={() => removeMeasurement(index, size.id, row.key)}>حذف</button></div>
                            </div>)}
                          </div>}
                          <button type="button" className={secondary} onClick={() => addMeasurement(index, size.id)}>＋ افزودن اندازه</button>
                        </div>}
                      </div>;
                    })}
                  </div>}
              </div>
              <div className="mt-5 border-t border-border pt-4">
                <label className="block text-sm font-medium">تصاویر این رنگ (اختیاری)
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    disabled={saving}
                    className={field}
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      const invalid = files.find(file =>
                        file.size <= 0 ||
                        file.size > 8 * 1024 * 1024 ||
                        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
                      );
                      if (invalid) {
                        setError("هر تصویر باید JPEG، PNG یا WebP و حداکثر ۸ مگابایت باشد.");
                        return;
                      }
                      setError("");
                      setColorImages(index, files);
                    }}
                  />
                </label>
                {color.imageFiles.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {color.imageFiles.map((item, imageIndex) => (
                      <article key={item.previewUrl} className="min-w-0 overflow-hidden rounded-lg border border-border">
                        <div className="border-b border-border bg-muted/40 py-1 text-center text-xs font-bold">{(imageIndex + 1).toLocaleString("fa-IR")}</div>
                        <div className="aspect-square bg-muted">
                          <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                        </div>
                        <div className="grid grid-cols-3 gap-1 p-2">
                          <button type="button" aria-label="انتقال تصویر به جایگاه قبلی" className={secondary + " min-h-10 min-w-0 flex-1 px-1"} disabled={saving || imageIndex === 0} onClick={() => moveColorImage(index, imageIndex, -1)}>←</button>
                          <button type="button" aria-label="انتقال تصویر به جایگاه بعدی" className={secondary + " min-h-10 min-w-0 flex-1 px-1"} disabled={saving || imageIndex === color.imageFiles.length - 1} onClick={() => moveColorImage(index, imageIndex, 1)}>→</button>
                          <button type="button" className={secondary + " min-h-10 min-w-0 flex-1 px-1"} disabled={saving} onClick={() => removeColorImage(index, imageIndex)}>حذف</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-xs text-muted-foreground">تصاویر پس از ایجاد محصول به همین ترتیب به گالری رنگ اضافه می‌شوند؛ تصویر اول، تصویر اصلی کارت محصول خواهد بود.</p>
              </div>
            </section>
          ))}
        </div>
      </section>

      <section className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">مجموع موجودی اولیه محصول</span>
          <strong className="text-lg tabular-nums">{totalInitialStock.toLocaleString("fa-IR")} عدد</strong>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">جمع موجودی تمام سایزهای انتخاب‌شده در همه رنگ‌ها</p>
      </section>

      {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</p>}
      <div className="mt-6 flex justify-center"><button disabled={saving} className={primary + " min-w-48 px-8 py-3.5 text-base"}>{saving ? "در حال ساخت محصول و ثبت موجودی…" : "ذخیره محصول"}</button></div>
    </form>
  );
}
