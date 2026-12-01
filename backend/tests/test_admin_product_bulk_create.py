import json
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.catalog.models import Category, Collection, ColorVariant, Product, Size, VariantImage, VariantSize, VariantSizeMeasurement
from apps.inventory.models import InventoryAdjustment
from tests.conftest import client_for

pytestmark = pytest.mark.django_db


def create_permissions():
    return (
        "catalog.add_product",
        "catalog.add_colorvariant",
        "catalog.add_variantsize",
        "catalog.view_variantsize",
        "catalog.add_variantimage",
        "inventory.add_inventoryadjustment",
    )


def test_staff_can_create_product_with_multiple_colors_and_sizes_atomically(make_staff):
    category = Category.objects.create(name="بافت", slug="bulk-create-knitwear-atomic")
    collection = Collection.objects.create(name="پاییز", slug="bulk-create-autumn-collection")
    small = Size.objects.create(code="bulk-s", label="Small", position=1)
    medium = Size.objects.create(code="bulk-m", label="Medium", position=2)
    actor = make_staff(*create_permissions())
    client = client_for(actor)

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "بافت چندرنگ",
            "slug": "admin-bulk-multi-color-knit",
            "description": "توضیحات محصول",
            "price": "850000",
            "sale_price": "790000",
            "category": category.pk,
            "collections": [collection.pk],
            "colors": [
                {
                    "name": "آبی",
                    "slug": "blue",
                    "hex_color": "#87CEEB",
                    "sizes": [
                        {"size": small.pk, "sku": "KNIT-BLUE-S", "stock_quantity": 7},
                        {"size": medium.pk, "sku": "KNIT-BLUE-M", "stock_quantity": 0},
                    ],
                },
                {
                    "name": "مشکی",
                    "slug": "black",
                    "hex_color": "#000000",
                    "sizes": [
                        {"size": small.pk, "sku": "KNIT-BLACK-S", "stock_quantity": 3},
                        {"size": medium.pk, "sku": "KNIT-BLACK-M", "stock_quantity": 0},
                    ],
                },
            ],
        },
        content_type="application/json",
    )

    assert response.status_code == 201, response.content
    product = Product.objects.get(slug="admin-bulk-multi-color-knit")
    assert product.is_active is False
    assert list(product.collections.values_list("pk", flat=True)) == [collection.pk]

    colors = list(ColorVariant.objects.filter(product=product).order_by("position"))
    assert [color.name for color in colors] == ["آبی", "مشکی"]
    assert all(color.product_code and color.product_code.isdecimal() for color in colors)
    assert VariantSize.objects.filter(variant__product=product).count() == 4
    assert set(
        VariantSize.objects.filter(variant__product=product).values_list("sku", flat=True)
    ) == {"KNIT-BLUE-S", "KNIT-BLUE-M", "KNIT-BLACK-S", "KNIT-BLACK-M"}
    stock_by_sku = dict(
        VariantSize.objects.filter(variant__product=product).values_list("sku", "stock_quantity")
    )
    assert stock_by_sku == {
        "KNIT-BLUE-S": 7,
        "KNIT-BLUE-M": 0,
        "KNIT-BLACK-S": 3,
        "KNIT-BLACK-M": 0,
    }
    adjustments = list(InventoryAdjustment.objects.order_by("variant_size_id"))
    assert len(adjustments) == 2
    assert all(item.created_by == actor for item in adjustments)
    assert {item.stock_after for item in adjustments} == {3, 7}
    assert len(response.json()["colors"]) == 2
    assert sum(len(color["sizes"]) for color in response.json()["colors"]) == 4


def test_bulk_product_creation_generates_internal_skus_when_staff_does_not_provide_them(make_staff):
    category = Category.objects.create(name="اکسسوری", slug="bulk-create-auto-sku-accessories")
    size = Size.objects.create(code="auto-sku-one", label="تک سایز")
    client = client_for(make_staff(*create_permissions()))
    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "کیف روزمره", "slug": "admin-bulk-auto-sku-bag", "price": "450000",
            "category": category.pk,
            "colors": [
                {"name": "قهوه‌ای", "slug": "brown", "sizes": [{"size": size.pk}]},
                {"name": "مشکی", "slug": "black", "sizes": [{"size": size.pk}]},
            ],
        },
        content_type="application/json",
    )
    assert response.status_code == 201, response.content
    rows = list(VariantSize.objects.filter(variant__product__slug="admin-bulk-auto-sku-bag").order_by("id"))
    assert len(rows) == 2
    assert len({row.sku for row in rows}) == 2
    assert all(row.sku.startswith("VZ-") for row in rows)
    assert all(row.stock_quantity == 0 for row in rows)


def test_bulk_product_creation_requires_all_model_add_permissions(make_staff):
    category = Category.objects.create(name="لباس", slug="bulk-create-clothes-permission")
    size = Size.objects.create(code="bulk-invalid-m", label="Medium")
    client = client_for(make_staff("catalog.add_product", "catalog.add_colorvariant"))

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "محصول",
            "slug": "admin-bulk-no-size-permission",
            "price": "100000",
            "category": category.pk,
            "colors": [
                {
                    "name": "آبی",
                    "slug": "blue",
                    "hex_color": "#0000ff",
                    "sizes": [{"size": size.pk, "sku": "PRODUCT-BLUE-M"}],
                }
            ],
        },
        content_type="application/json",
    )

    assert response.status_code == 403
    assert not Product.objects.filter(slug="admin-bulk-no-size-permission").exists()


def test_bulk_product_creation_rejects_duplicate_skus_without_partial_records(make_staff):
    category = Category.objects.create(name="لباس", slug="bulk-create-clothing-invalid")
    size = Size.objects.create(code="bulk-dup-m", label="Medium")
    client = client_for(make_staff(*create_permissions()))

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "محصول نامعتبر",
            "slug": "admin-bulk-duplicate-sku",
            "price": "100000",
            "category": category.pk,
            "colors": [
                {
                    "name": "آبی",
                    "slug": "blue",
                    "hex_color": "#0000ff",
                    "sizes": [{"size": size.pk, "sku": "DUPLICATE-SKU"}],
                },
                {
                    "name": "مشکی",
                    "slug": "black",
                    "hex_color": "#000000",
                    "sizes": [{"size": size.pk, "sku": "DUPLICATE-SKU"}],
                },
            ],
        },
        content_type="application/json",
    )

    assert response.status_code == 400
    assert not Product.objects.filter(slug="admin-bulk-duplicate-sku").exists()
    assert not ColorVariant.objects.filter(product__slug="admin-bulk-duplicate-sku").exists()
    assert not VariantSize.objects.filter(variant__product__slug="admin-bulk-duplicate-sku").exists()


def test_bulk_product_creation_generates_product_and_color_slugs_for_staff(make_staff):
    category = Category.objects.create(name="لباس", slug="bulk-create-generated-slugs")
    size = Size.objects.create(code="generated-slug-one", label="تک سایز")
    client = client_for(make_staff(*create_permissions()))

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "پیراهن ساده",
            "price": "390000",
            "category": category.pk,
            "colors": [
                {"name": "آبی", "sizes": [{"size": size.pk}]},
                {"name": "مشکی", "sizes": [{"size": size.pk}]},
            ],
        },
        content_type="application/json",
    )

    assert response.status_code == 201, response.content
    payload = response.json()
    assert payload["slug"].startswith("product-")
    assert len(payload["slug"]) <= 220
    assert [color["slug"].startswith("color-") for color in payload["colors"]] == [True, True]
    product = Product.objects.get(pk=payload["id"])
    assert product.slug == payload["slug"]
    assert len(set(product.color_variants.values_list("slug", flat=True))) == 2


def test_bulk_product_creation_saves_measurements_for_each_exact_color_size(make_staff):
    category = Category.objects.create(name="شلوار", slug="bulk-create-measurements-trousers")
    size = Size.objects.create(code="measurement-m", label="M")
    client = client_for(make_staff(*create_permissions()))

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "شلوار با اندازه‌ها",
            "slug": "admin-bulk-measurement-trousers",
            "price": "650000",
            "category": category.pk,
            "colors": [{
                "name": "مشکی",
                "sizes": [{
                    "size": size.pk,
                    "stock_quantity": 2,
                    "measurements": [
                        {"name": "Waist", "value": "کش", "unit": ""},
                        {"name": "Hip", "value": "98", "unit": "cm"},
                        {"name": "Inseam", "value": ""},
                    ],
                }],
            }],
        },
        content_type="application/json",
    )

    assert response.status_code == 201, response.content
    variant_size = VariantSize.objects.get(variant__product__slug="admin-bulk-measurement-trousers")
    rows = list(VariantSizeMeasurement.objects.filter(variant_size=variant_size).order_by("position"))
    assert [(row.name, row.value, row.unit, row.position) for row in rows] == [
        ("Waist", "کش", "", 0),
        ("Hip", "98", "cm", 1),
    ]



def test_bulk_product_creation_calculates_discount_percentage_on_server(make_staff):
    category = Category.objects.create(name="لباس", slug="bulk-discount-server")
    size = Size.objects.create(code="discount-m", label="M")
    client = client_for(make_staff(*create_permissions()))
    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "محصول تخفیف‌دار",
            "slug": "admin-bulk-discount-server",
            "price": "100000",
            "discount_percent": "20.00",
            "category": category.pk,
            "colors": [{"name": "مشکی", "sizes": [{"size": size.pk}]}],
        },
        content_type="application/json",
    )
    assert response.status_code == 201, response.content
    product = Product.objects.get(slug="admin-bulk-discount-server")
    assert product.price == 100000
    assert product.sale_price == 80000


def test_bulk_product_creation_rejects_discount_that_rounds_to_zero(make_staff):
    category = Category.objects.create(name="لباس", slug="bulk-discount-round-zero")
    size = Size.objects.create(code="discount-zero-m", label="M")
    client = client_for(make_staff(*create_permissions()))
    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "name": "محصول تخفیف نامعتبر",
            "slug": "admin-bulk-discount-round-zero",
            "price": "1000",
            "discount_percent": "99.99",
            "category": category.pk,
            "colors": [{"name": "مشکی", "sizes": [{"size": size.pk}]}],
        },
        content_type="application/json",
    )
    assert response.status_code == 400
    assert not Product.objects.filter(slug="admin-bulk-discount-round-zero").exists()



def test_product_creation_uploads_color_images_as_webp_in_the_same_request(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    category = Category.objects.create(name="لباس", slug="bulk-create-image-atomic")
    size = Size.objects.create(code="image-atomic-m", label="M")
    buffer = BytesIO()
    Image.new("RGB", (32, 24), (20, 40, 60)).save(buffer, format="PNG")
    upload = SimpleUploadedFile("color-front.png", buffer.getvalue(), content_type="image/png")
    second_buffer = BytesIO()
    Image.new("RGB", (24, 24), (60, 40, 20)).save(second_buffer, format="PNG")
    second_upload = SimpleUploadedFile("color-back.png", second_buffer.getvalue(), content_type="image/png")
    client = client_for(make_staff(*create_permissions()))

    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "workspace": json.dumps({
                "name": "محصول همراه تصویر",
                "slug": "admin-bulk-product-image-atomic",
                "price": "250000",
                "discount_percent": 0,
                "category": category.pk,
                "colors": [{
                    "name": "آبی",
                    "hex_color": "#123456",
                    "image_count": 2,
                    "sizes": [{"size": size.pk, "stock_quantity": 2}],
                }],
            }),
            "image_0_0": upload,
            "image_0_1": second_upload,
        },
    )
    assert response.status_code == 201, response.content
    product = Product.objects.get(slug="admin-bulk-product-image-atomic")
    images = list(VariantImage.objects.filter(variant__product=product).order_by("position"))
    assert len(images) == 2
    assert images[0].is_primary is True and images[0].position == 0
    assert images[1].is_primary is False and images[1].position == 1
    for image in images:
        assert image.storage_key.endswith(".webp")
        assert image.content_type == "image/webp"
        with Image.open(tmp_path / image.storage_key) as optimized:
            assert optimized.format == "WEBP"
            assert optimized.n_frames == 1


def test_product_creation_rejects_bad_image_without_partial_product(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    category = Category.objects.create(name="لباس", slug="bulk-create-image-rollback")
    size = Size.objects.create(code="image-rollback-m", label="M")
    valid_buffer = BytesIO()
    Image.new("RGB", (16, 16), (20, 40, 60)).save(valid_buffer, format="PNG")
    valid = SimpleUploadedFile("valid.png", valid_buffer.getvalue(), content_type="image/png")
    corrupt = SimpleUploadedFile("spoofed.png", b"not-an-image", content_type="image/png")
    client = client_for(make_staff(*create_permissions()))
    response = client.post(
        "/api/admin/catalog/products/create-with-variants/",
        {
            "workspace": json.dumps({
                "name": "محصول تصویر خراب",
                "slug": "admin-bulk-product-image-rollback",
                "price": "250000",
                "category": category.pk,
                "colors": [{
                    "name": "مشکی",
                    "image_count": 2,
                    "sizes": [{"size": size.pk}],
                }],
            }),
            "image_0_0": valid,
            "image_0_1": corrupt,
        },
    )
    assert response.status_code == 400
    assert not Product.objects.filter(slug="admin-bulk-product-image-rollback").exists()
    assert not list(tmp_path.rglob("*.webp"))
