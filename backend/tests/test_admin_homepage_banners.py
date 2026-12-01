from datetime import timedelta
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image

from apps.catalog.homepage_banner_admin import delete_unreferenced_banner_media
from apps.catalog.models import HomepageBanner, HomepageBannerGroup
from tests.conftest import client_for

pytestmark = pytest.mark.django_db


def image_file(name="banner.png", color=(20, 30, 40)):
    buffer = BytesIO()
    Image.new("RGB", (64, 32), color).save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


def test_homepage_banner_admin_requires_staff_and_model_permission(customer_client, make_staff):
    assert customer_client.get("/api/admin/homepage/banners/").status_code in (401, 403)
    assert client_for(make_staff()).get("/api/admin/homepage/banners/").status_code == 403


def test_homepage_banner_draft_publish_and_public_visibility(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    client = client_for(make_staff(
        "catalog.add_homepagebanner",
        "catalog.view_homepagebanner",
        "catalog.change_homepagebanner",
    ))
    response = client.post("/api/admin/homepage/banners/", {
        "title": "تابستان",
        "alt_text": "بنر مجموعه تابستانی ودزمانی",
        "desktop_image": image_file(),
        "cta_label": "مشاهده محصولات",
        "cta_url": "/products",
        "position": 0,
        "status": "draft",
    })
    assert response.status_code == 201, response.content
    banner_id = response.json()["id"]
    stored = HomepageBanner.objects.get(pk=banner_id)
    assert stored.desktop_image.name.endswith(".webp")
    with Image.open(stored.desktop_image.path) as optimized:
        assert optimized.format == "WEBP"
        assert optimized.n_frames == 1
    empty_public = client.get("/api/catalog/homepage-banners/").json()
    assert empty_public == {"groups": [], "banners": []}

    published = client.patch(
        f"/api/admin/homepage/banners/{banner_id}/",
        data='{"status":"published"}',
        content_type="application/json",
    )
    assert published.status_code == 200, published.content
    banner = HomepageBanner.objects.get(pk=banner_id)
    assert banner.published_at is not None
    public = client.get("/api/catalog/homepage-banners/")
    assert public.status_code == 200
    assert len(public.json()["banners"]) == 1
    assert public.json()["banners"][0]["cta_url"] == "/products"


def test_homepage_banner_rejects_external_cta_and_invalid_schedule(make_staff):
    client = client_for(make_staff("catalog.add_homepagebanner", "catalog.view_homepagebanner"))
    response = client.post("/api/admin/homepage/banners/", {
        "title": "بنر",
        "alt_text": "متن جایگزین",
        "desktop_image": image_file(),
        "cta_url": "https://example.com",
    })
    assert response.status_code == 400
    assert "cta_url" in response.json()["error"]["details"]

    start = timezone.now()
    end = start - timedelta(minutes=1)
    response = client.post("/api/admin/homepage/banners/", {
        "title": "بنر",
        "alt_text": "متن جایگزین",
        "desktop_image": image_file("second.png"),
        "starts_at": start.isoformat(),
        "ends_at": end.isoformat(),
    })
    assert response.status_code == 400
    assert "ends_at" in response.json()["error"]["details"]


def test_only_main_group_is_public_and_slideshow_setting_is_exposed(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    main, _ = HomepageBannerGroup.objects.get_or_create(
        slug="main",
        defaults={"name": "بنرهای صفحه اصلی", "position": 0, "is_active": True, "is_slideshow": True},
    )
    main.is_active = True
    main.is_slideshow = True
    main.save(update_fields=["is_active", "is_slideshow"])
    client = client_for(make_staff(
        "catalog.add_homepagebanner", "catalog.view_homepagebanner", "catalog.change_homepagebanner",
        "catalog.add_homepagebannergroup", "catalog.view_homepagebannergroup", "catalog.change_homepagebannergroup",
    ))
    off = client.patch(
        f"/api/admin/homepage/banner-groups/{main.pk}/",
        {"is_slideshow": False},
        content_type="application/json",
    )
    assert off.status_code == 200, off.content
    assert off.json()["is_slideshow"] is False
    on = client.patch(
        f"/api/admin/homepage/banner-groups/{main.pk}/",
        {"is_slideshow": True},
        content_type="application/json",
    )
    assert on.status_code == 200, on.content
    assert on.json()["is_slideshow"] is True

    other = HomepageBannerGroup.objects.create(
        name="گروه قدیمی", slug="legacy-special", position=1, is_active=True,
    )
    for group_id, filename in ((main.pk, "main.png"), (other.pk, "other.png")):
        created = client.post("/api/admin/homepage/banners/", {
            "group": group_id, "title": filename, "alt_text": filename,
            "desktop_image": image_file(filename), "status": "published",
        })
        assert created.status_code == 201, created.content

    public = client.get("/api/catalog/homepage-banners/")
    assert public.status_code == 200
    assert [group["slug"] for group in public.json()["groups"]] == ["main"]
    assert public.json()["groups"][0]["is_slideshow"] is True
    assert len(public.json()["banners"]) == 1
    assert public.json()["banners"][0]["title"] == "main.png"


def test_banner_delete_removes_record_and_unreferenced_image(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    client = client_for(make_staff(
        "catalog.add_homepagebanner", "catalog.view_homepagebanner",
        "catalog.change_homepagebanner", "catalog.delete_homepagebanner",
    ))
    created = client.post("/api/admin/homepage/banners/", {
        "title": "برای حذف", "alt_text": "بنر آزمایشی",
        "desktop_image": image_file("delete.png"), "status": "draft",
    })
    assert created.status_code == 201, created.content
    banner = HomepageBanner.objects.get(pk=created.json()["id"])
    image_key = banner.desktop_image.name
    image_path = banner.desktop_image.path
    assert client.delete(f"/api/admin/homepage/banners/{banner.pk}/").status_code == 204
    assert not HomepageBanner.objects.filter(pk=banner.pk).exists()
    # Execute the on-commit cleanup helper explicitly inside pytest's outer transaction.
    delete_unreferenced_banner_media([image_key])
    assert not __import__("os").path.exists(image_path)


def test_banner_revision_snapshot_keeps_its_group(make_staff, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    group_a = HomepageBannerGroup.objects.get(slug="main")
    group_b = HomepageBannerGroup.objects.create(name="ویژه", slug="banner-revision-special")
    client = client_for(make_staff(
        "catalog.add_homepagebanner",
        "catalog.view_homepagebanner",
        "catalog.change_homepagebanner",
    ))
    created = client.post("/api/admin/homepage/banners/", {
        "group": group_a.pk,
        "title": "بنر",
        "alt_text": "تصویر بنر",
        "desktop_image": image_file("revision.png"),
        "status": "draft",
    })
    assert created.status_code == 201, created.content
    banner_id = created.json()["id"]

    changed = client.patch(
        f"/api/admin/homepage/banners/{banner_id}/",
        {"group": group_b.pk},
        content_type="application/json",
    )
    assert changed.status_code == 200, changed.content
    history = client.get(f"/api/admin/homepage/banners/{banner_id}/revisions/")
    first_revision = history.json()[1]
    assert first_revision["snapshot"]["group"] == group_a.pk

    restored = client.post(
        f"/api/admin/homepage/banners/{banner_id}/revisions/",
        {"revision_id": first_revision["id"]},
        content_type="application/json",
    )
    assert restored.status_code == 200, restored.content
    assert HomepageBanner.objects.get(pk=banner_id).group_id == group_a.pk



def test_homepage_banner_rejects_animated_webp_upload(make_staff):
    buffer = BytesIO()
    frames = [Image.new("RGB", (16, 16), color) for color in ("red", "blue")]
    frames[0].save(buffer, format="WEBP", save_all=True, append_images=frames[1:], duration=100, loop=0)
    animated = SimpleUploadedFile("animated.webp", buffer.getvalue(), content_type="image/webp")
    client = client_for(make_staff("catalog.add_homepagebanner", "catalog.view_homepagebanner"))
    response = client.post("/api/admin/homepage/banners/", {
        "title": "بنر متحرک",
        "alt_text": "بنر متحرک",
        "desktop_image": animated,
        "status": "draft",
    })
    assert response.status_code == 400
    assert not HomepageBanner.objects.filter(title="بنر متحرک").exists()
