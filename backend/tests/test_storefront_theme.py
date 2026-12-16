import json

import pytest

from apps.catalog.models import StorefrontTheme, default_storefront_theme_settings
from tests.conftest import client_for


pytestmark = pytest.mark.django_db


def valid_settings(**overrides):
    value = {
        "mode": "light",
        "primary": "#223344",
        "primary_foreground": "#ffffff",
        "accent": "#eeeeee",
        "accent_foreground": "#111111",
        "font": "persian-modern",
        "radius": "rounded",
        "motion": "subtle",
        "pages": {},
    }
    value.update(overrides)
    return {"settings": value}


def test_storefront_theme_admin_requires_staff_and_model_permissions(customer_client, make_staff):
    assert customer_client.get("/api/admin/storefront/theme/").status_code in (401, 403)
    assert client_for(make_staff()).get("/api/admin/storefront/theme/").status_code == 403


def test_legacy_saved_theme_settings_receive_default_mode(make_staff):
    legacy = {
        "primary": "#223344",
        "primary_foreground": "#ffffff",
        "accent": "#eeeeee",
        "accent_foreground": "#111111",
        "font": "system",
        "radius": "medium",
        "motion": "standard",
    }
    StorefrontTheme.objects.update_or_create(pk=1, defaults={"draft_settings": legacy, "published_settings": legacy})
    client = client_for(make_staff("catalog.view_storefronttheme"))
    response = client.get("/api/admin/storefront/theme/")
    assert response.status_code == 200
    assert response.json()["draft_settings"]["mode"] == "light"
    assert response.json()["published_settings"]["mode"] == "light"


def test_theme_draft_is_not_public_until_published(make_staff):
    client = client_for(make_staff(
        "catalog.view_storefronttheme",
        "catalog.change_storefronttheme",
    ))
    draft = valid_settings()
    response = client.patch(
        "/api/admin/storefront/theme/",
        data=json.dumps(draft),
        content_type="application/json",
    )
    assert response.status_code == 200, response.content
    expected_settings = {**default_storefront_theme_settings(), **draft["settings"]}
    assert response.json()["draft_settings"] == expected_settings

    public_before = client.get("/api/catalog/storefront/theme/")
    assert public_before.status_code == 200
    assert public_before.json()["settings"]["mode"] == "light"
    assert public_before.json()["settings"]["primary"] == "#6a2931"

    published = client.post(
        "/api/admin/storefront/theme/",
        data='{"action":"publish"}',
        content_type="application/json",
    )
    assert published.status_code == 200, published.content
    public_after = client.get("/api/catalog/storefront/theme/")
    assert public_after.json()["settings"] == expected_settings


@pytest.mark.parametrize(
    "overrides",
    [
        {"primary": "red"},
        {"mode": "auto"},
        {"font": "external-font-url"},
        {"radius": "999px"},
        {"motion": "javascript:alert(1)"},
    ],
)
def test_theme_rejects_unapproved_tokens(make_staff, overrides):
    client = client_for(make_staff(
        "catalog.view_storefronttheme",
        "catalog.change_storefronttheme",
    ))
    response = client.patch(
        "/api/admin/storefront/theme/",
        data=json.dumps(valid_settings(**overrides)),
        content_type="application/json",
    )
    assert response.status_code == 400



def test_per_page_theme_settings_remain_draft_until_publish(make_staff):
    client = client_for(make_staff(
        "catalog.view_storefronttheme",
        "catalog.change_storefronttheme",
    ))
    pages = {
        "/": {"background_color": "#101010", "background_image": "/media/home.webp"},
        "/products/*": {"background_color": "#202020"},
    }
    draft = valid_settings(pages=pages)
    response = client.patch(
        "/api/admin/storefront/theme/",
        data=json.dumps(draft),
        content_type="application/json",
    )
    assert response.status_code == 200, response.content
    assert response.json()["draft_settings"]["pages"] == pages

    public_before = client.get("/api/catalog/storefront/theme/")
    assert public_before.json()["settings"]["pages"] == {}

    published = client.post(
        "/api/admin/storefront/theme/",
        data='{"action":"publish"}',
        content_type="application/json",
    )
    assert published.status_code == 200, published.content
    public_after = client.get("/api/catalog/storefront/theme/")
    assert public_after.json()["settings"]["pages"] == pages


@pytest.mark.parametrize(
    "pages",
    [
        {"//outside": {"background_color": "#101010"}},
        {"/": {"background_color": "red"}},
        {"/": {"background_image": "javascript:alert(1)"}},
        {"/": {"unknown": "value"}},
    ],
)
def test_theme_rejects_invalid_page_theme_settings(make_staff, pages):
    client = client_for(make_staff(
        "catalog.view_storefronttheme",
        "catalog.change_storefronttheme",
    ))
    response = client.patch(
        "/api/admin/storefront/theme/",
        data=json.dumps(valid_settings(pages=pages)),
        content_type="application/json",
    )
    assert response.status_code == 400
