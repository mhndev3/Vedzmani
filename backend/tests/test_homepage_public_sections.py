from rest_framework.test import APIClient
import pytest

from apps.catalog.models import Category, ColorVariant, HomepageSection, Product


@pytest.mark.django_db
def test_public_homepage_exposes_only_published_sections():
    HomepageSection.objects.create(title="پیش‌نویس", section_type=HomepageSection.TYPE_NEWEST_PRODUCTS)
    published = HomepageSection.objects.create(
        title="جدیدترین‌ها",
        section_type=HomepageSection.TYPE_NEWEST_PRODUCTS,
        status=HomepageSection.STATUS_PUBLISHED,
    )
    response = APIClient().get("/api/catalog/homepage-sections/")
    assert response.status_code == 200
    assert [item["id"] for item in response.data["sections"]] == [published.id]
    assert response.data["sections"][0]["title"] == "جدیدترین‌ها"


@pytest.mark.django_db
def test_newest_homepage_section_can_pin_selected_product_cards():
    category = Category.objects.create(name="بافت", slug="homepage-pinned-knitwear")
    pinned_product = Product.objects.create(
        category=category, name="محصول منتخب قدیمی", slug="homepage-pinned-old",
        price="1000000", is_active=True,
    )
    newest_product = Product.objects.create(
        category=category, name="محصول تازه", slug="homepage-pinned-new",
        price="1200000", is_active=True,
    )
    ColorVariant.objects.create(
        product=pinned_product, name="آبی", slug="blue", position=0,
    )
    ColorVariant.objects.create(
        product=pinned_product, name="سرمه‌ای", slug="navy", position=1,
    )
    ColorVariant.objects.create(
        product=newest_product, name="مشکی", slug="black", position=0,
    )
    section = HomepageSection.objects.create(
        title="جدیدترین‌ها با محصولات منتخب",
        section_type=HomepageSection.TYPE_NEWEST_PRODUCTS,
        status=HomepageSection.STATUS_PUBLISHED,
        item_limit=2,
    )
    section.products.add(pinned_product)

    response = APIClient().get("/api/catalog/homepage-sections/")
    assert response.status_code == 200
    row = response.data["sections"][0]
    assert row["product_ids"] == [pinned_product.pk]
    assert [item["id"] for item in row["products"]] == [pinned_product.pk, newest_product.pk]



@pytest.mark.django_db
def test_selected_products_section_returns_one_card_per_parent_product():
    category = Category.objects.create(name="جکت چرم", slug="homepage-selected-leather")
    product = Product.objects.create(
        category=category, name="جکت چرمی", slug="homepage-selected-leather-product",
        price="2500000", is_active=True,
    )
    ColorVariant.objects.create(product=product, name="مشکی", slug="black", position=0)
    ColorVariant.objects.create(product=product, name="قهوه‌ای", slug="brown", position=1)
    section = HomepageSection.objects.create(
        title="منتخب جکت‌ها",
        section_type=HomepageSection.TYPE_PRODUCTS,
        status=HomepageSection.STATUS_PUBLISHED,
        item_limit=8,
    )
    section.products.add(product)

    response = APIClient().get("/api/catalog/homepage-sections/")

    assert response.status_code == 200
    row = response.data["sections"][0]
    assert row["product_ids"] == [product.pk]
    assert [item["id"] for item in row["products"]] == [product.pk]
    assert [color["slug"] for color in row["products"][0]["colors"]] == ["black", "brown"]
    assert "variant_id" not in row["products"][0]
