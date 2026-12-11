"""E2E-only helper for the checkout tests (NOT production code).

Run against a THROWAWAY database only, from the backend directory. It refuses to run unless
E2E_THROWAWAY_DB=1 is set (your confirmation that the database is disposable; see the guard below):

  cd backend
  E2E_THROWAWAY_DB=1 E2E_ACTION=session E2E_PHONE=09120000001 python manage.py shell -c "exec(open('../e2e/e2e_helper.py', encoding='utf-8').read())"

(Use `-c exec(...)`, not < file: piped stdin is not executed on Windows and fails silently.)

Why it exists: production sign-in needs an SMS provider that does not exist yet, so a test
cannot complete the real OTP flow. This creates a real user and a real server-side Django
session through Django's own `force_login` (the same session store `login()` writes to). The
browser then presents that cookie exactly as it would a real login cookie. Everything after
that (cart, CSRF, checkout, order creation) goes through the real API with no bypass.

Actions (E2E_ACTION):
  session    create/get the user for E2E_PHONE and return a sessionid + variant-size ids/stock
  set_stock  set VariantSize.stock_quantity for E2E_SKU to E2E_STOCK (simulates stock changing
             after an item is already in a cart; the cart API itself refuses over-stock adds)
"""

import json
import os

# --- Safety guard (runs before any database access) -------------------------------------------------
# This script writes to whatever database DATABASE_URL points at. It refuses to run unless
# E2E_THROWAWAY_DB=1 confirms the database is disposable and the settings module is non-production.
from django.conf import settings  # noqa: E402

if os.environ.get("E2E_THROWAWAY_DB") != "1":
    raise SystemExit(
        "refusing to run: set E2E_THROWAWAY_DB=1 to confirm DATABASE_URL points at a disposable test "
        "database (never a development, staging or production one)"
    )
if settings.SETTINGS_MODULE not in ("config.settings.dev", "config.settings.test"):
    raise SystemExit(f"refusing to run with settings module {settings.SETTINGS_MODULE!r}")
# -----------------------------------------------------------------------------------------------------

from django.test import Client

from django.contrib.auth.models import Permission
from django.db.models import Q
from django.utils import timezone
from decimal import Decimal

from apps.accounts.models import User
from apps.catalog.models import VariantSize
from apps.orders.models import Order, OrderItem, OrderStatusHistory

action = os.environ["E2E_ACTION"]

if action == "session":
    user, _created = User.objects.get_or_create_by_phone(os.environ["E2E_PHONE"])
    client = Client()
    client.force_login(user)
    variants = VariantSize.objects.all()
    out = {
        "sessionid": client.cookies["sessionid"].value,
        "phone": user.phone,
        "variantSizeIds": {variant.sku: variant.id for variant in variants},
        "variantSizeStockQuantities": {
            variant.sku: variant.stock_quantity for variant in variants
        },
    }
elif action == "admin_session":
    # A real staff session with only the catalog-category permissions exercised by the admin E2E spec.
    # This action is permitted only on the guarded disposable E2E database above.
    user, _created = User.objects.get_or_create_by_phone(os.environ["E2E_PHONE"])
    user.is_staff = True
    user.is_active = True
    user.save(update_fields=["is_staff", "is_active"])
    permissions = Permission.objects.filter(
        Q(content_type__app_label="catalog", codename__in=["view_category", "add_category", "change_category"])
        | Q(content_type__app_label="orders", codename__in=["view_order", "change_order", "view_order_pii"])
        | Q(content_type__app_label="catalog", codename__in=[
            "view_homepagebanner", "add_homepagebanner", "change_homepagebanner",
            "view_homepagebannergroup", "add_homepagebannergroup", "change_homepagebannergroup",
            "view_homepagesection", "add_homepagesection", "change_homepagesection", "delete_homepagesection",
            "view_product", "add_product", "change_product",
            "view_collection", "view_size", "add_size",
            "view_colorvariant", "add_colorvariant", "change_colorvariant",
            "view_variantsize", "add_variantsize", "change_variantsize",
            "view_variantimage", "add_variantimage", "change_variantimage",
        ])
        | Q(content_type__app_label="catalog", codename__in=[
            "view_storefronttheme", "change_storefronttheme",
        ])
        | Q(content_type__app_label="inventory", codename__in=[
            "add_inventoryadjustment", "view_inventoryadjustment",
        ])
    )
    if permissions.count() != 35:
        raise SystemExit("required catalog, inventory, order and homepage admin permissions were not found")
    user.user_permissions.add(*permissions)
    client = Client()
    client.force_login(user)
    out = {"sessionid": client.cookies["sessionid"].value, "phone": user.phone}
elif action == "paid_order":
    # Create one synthetic paid order for fulfillment E2E, using only the disposable seeded catalog.
    variant_size = VariantSize.objects.select_related("variant__product", "size").order_by("id").first()
    if variant_size is None:
        raise SystemExit("the E2E catalog has no variant size")
    customer, _created = User.objects.get_or_create_by_phone(os.environ["E2E_PHONE"])
    customer.first_name = "E2E"
    customer.last_name = "Customer"
    customer.national_code = "1" + customer.phone[-9:]
    customer.save(update_fields=["first_name", "last_name", "national_code"])
    order = Order.objects.create(
        user=customer,
        customer_phone=customer.phone,
        recipient_name="E2E Recipient",
        recipient_first_name=customer.first_name,
        recipient_last_name=customer.last_name,
        national_code=customer.national_code,
        province="Tehran",
        city="Tehran",
        address="E2E Test Address",
        postal_code="1234567890",
        total=Decimal("1000"),
        payment_status=Order.PAID,
        paid_at=timezone.now(),
        status=Order.UNDER_REVIEW,
    )
    OrderStatusHistory.objects.create(
        order=order,
        previous_status=Order.PENDING,
        new_status=Order.UNDER_REVIEW,
        note="E2E paid-order fixture",
    )
    OrderItem.objects.create(
        order=order,
        variant_size=variant_size,
        product_name=variant_size.variant.product.name,
        color_name=variant_size.variant.name,
        size_label=variant_size.size.label,
        sku=variant_size.sku,
        unit_price=Decimal("1000"),
        quantity=1,
        subtotal=Decimal("1000"),
    )
    client = Client()
    client.force_login(customer)
    out = {"sessionid": client.cookies["sessionid"].value, "phone": customer.phone, "orderId": order.pk}
elif action == "set_stock":
    updated = VariantSize.objects.filter(sku=os.environ["E2E_SKU"]).update(
        stock_quantity=int(os.environ["E2E_STOCK"])
    )
    out = {"updated": updated}
else:
    raise SystemExit(f"unknown E2E_ACTION: {action}")

print("E2E_JSON:" + json.dumps(out))
