"""Permission, PII and fulfillment boundaries for the staff order workspace."""
import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.accounts.phone import normalize_phone
from apps.orders import services
from apps.orders.models import Order
from tests.conftest import DELIVERY, ApiClient, client_for
from tests.test_cart_api import make_vs
from tests.test_orders_api import fill_cart

pytestmark = pytest.mark.django_db


def create_order(*, paid=True):
    customer_client = ApiClient()
    customer_client.login("09120000991")
    customer = User.objects.get(phone=normalize_phone("09120000991"))
    customer.first_name = "مینا"
    customer.last_name = "احمدی"
    customer.national_code = "1234567891"
    customer.save(update_fields=["first_name", "last_name", "national_code"])
    fill_cart(customer, (make_vs(stock=5), 1))
    order = services.create_order(customer, DELIVERY)
    if paid:
        order.payment_status = order.PAID
        order.status = order.UNDER_REVIEW
        order.paid_at = timezone.now()
        order.save(update_fields=["payment_status", "status", "paid_at", "updated_at"])
    return order


def test_order_workspace_requires_staff_and_explicit_view_permission(customer_client, make_staff):
    assert customer_client.get("/api/admin/orders/").status_code in (401, 403)
    assert client_for(make_staff()).get("/api/admin/orders/").status_code == 403


def test_order_workspace_masks_pii_without_dedicated_permission(make_staff):
    order = create_order()
    client = client_for(make_staff("orders.view_order"))
    response = client.get("/api/admin/orders/")
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["count"] == 1
    row = body["results"][0]
    assert row["id"] == order.id
    assert row["pii_hidden"] is True
    assert row["customer_phone"] != order.customer_phone
    assert row["recipient_name"] == ""
    assert row["address"] == ""
    assert row["items"][0]["sku"]


def test_order_workspace_shows_delivery_pii_only_with_explicit_permission(make_staff):
    order = create_order()
    client = client_for(make_staff("orders.view_order", "orders.view_order_pii"))
    response = client.get(f"/api/admin/orders/{order.pk}/")
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["pii_hidden"] is False
    assert body["customer_phone"] == order.customer_phone
    assert body["recipient_name"] == order.recipient_name
    assert body["postal_code"] == order.postal_code


def test_order_workspace_filters_status_and_rejects_unknown_status(make_staff):
    create_order()
    client = client_for(make_staff("orders.view_order"))
    assert client.get("/api/admin/orders/?status=under_review").json()["count"] == 1
    assert client.get("/api/admin/orders/?status=pending").json()["count"] == 0
    assert client.get("/api/admin/orders/?status=not-a-status").status_code == 400


def test_order_workspace_has_no_mutation_methods(make_staff):
    client = client_for(make_staff("orders.view_order"))
    assert client.post("/api/admin/orders/", {}, content_type="application/json").status_code == 405


def test_order_workspace_excludes_unpaid_orders(make_staff):
    create_order(paid=False)
    client = client_for(make_staff("orders.view_order"))
    assert client.get("/api/admin/orders/").json()["count"] == 0


def test_paid_order_status_transitions_are_sequential_and_audited(make_staff):
    order = create_order()
    client = client_for(make_staff("orders.view_order", "orders.change_order"))
    for next_status in ("shipping", "shipped"):
        response = client.post(
            f"/api/admin/orders/{order.pk}/status/",
            {"status": next_status},
            content_type="application/json",
        )
        assert response.status_code == 400
    for next_status in ("confirmed", "shipping", "shipped"):
        response = client.post(
            f"/api/admin/orders/{order.pk}/status/",
            {"status": next_status, "note": "تست وضعیت"},
            content_type="application/json",
        )
        assert response.status_code == 200, response.content
    order.refresh_from_db()
    assert order.status == Order.SHIPPED
    assert list(order.status_history.values_list("new_status", flat=True)) == [
        Order.CONFIRMED, Order.SHIPPING, Order.SHIPPED,
    ]


def test_staff_without_change_permission_cannot_change_order_status(make_staff):
    order = create_order()
    client = client_for(make_staff("orders.view_order"))
    response = client.post(
        f"/api/admin/orders/{order.pk}/status/",
        {"status": "confirmed"},
        content_type="application/json",
    )
    assert response.status_code == 403
    order.refresh_from_db()
    assert order.status == Order.UNDER_REVIEW and order.status_history.count() == 0



def test_order_recipient_profile_snapshot_is_pii_permission_gated(make_staff):
    order = create_order()
    masked_client = client_for(make_staff("orders.view_order"))
    masked = masked_client.get(f"/api/admin/orders/{order.pk}/").json()
    assert masked["pii_hidden"] is True
    assert masked["recipient_first_name"] == ""
    assert masked["recipient_last_name"] == ""
    assert masked["national_code"] == ""

    authorized_client = client_for(make_staff("orders.view_order", "orders.view_order_pii"))
    visible = authorized_client.get(f"/api/admin/orders/{order.pk}/").json()
    assert visible["pii_hidden"] is False
    assert visible["recipient_first_name"] == "مینا"
    assert visible["recipient_last_name"] == "احمدی"
    assert visible["national_code"] == "1234567891"
