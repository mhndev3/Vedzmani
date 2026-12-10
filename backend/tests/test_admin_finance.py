from datetime import datetime, time, timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.orders.models import Order, OrderItem
from tests.conftest import DELIVERY, client_for, new_phone

pytestmark = pytest.mark.django_db


def make_order(*, amount, payment_status, day, variant_size=None, quantity=1):
    user = get_user_model().objects.create_user(new_phone())
    # Keep today's paid order in the past even when CI runs just after
    # local midnight; a future paid_at must not count as already received revenue.
    local_noon = (
        timezone.localtime() - timedelta(minutes=5)
        if day == timezone.localdate()
        else timezone.make_aware(
            datetime.combine(day, time(hour=12)),
            timezone.get_current_timezone(),
        )
    )
    order = Order.objects.create(
        user=user,
        customer_phone=user.phone,
        total=Decimal(str(amount)),
        payment_status=payment_status,
        paid_at=local_noon if payment_status == Order.PAID else None,
        status=Order.UNDER_REVIEW if payment_status == Order.PAID else Order.PENDING,
        **DELIVERY,
    )
    Order.objects.filter(pk=order.pk).update(created_at=local_noon)
    if variant_size is not None:
        OrderItem.objects.create(
            order=order,
            variant_size=variant_size,
            product_name=variant_size.variant.product.name,
            color_name=variant_size.variant.name,
            size_label=variant_size.size.label,
            sku=variant_size.sku,
            unit_price=Decimal(str(amount)) / quantity,
            quantity=quantity,
            subtotal=Decimal(str(amount)),
        )
    return order


def test_finance_report_requires_staff_order_permission(customer_client, make_staff):
    assert customer_client.get("/api/admin/finance/report/").status_code in (401, 403)
    assert client_for(make_staff()).get("/api/admin/finance/report/").status_code == 403


def test_finance_report_counts_only_verified_paid_orders_and_exposes_no_pii(make_staff, make_variant_size):
    today = timezone.localdate()
    yesterday = today - timedelta(days=1)
    variant_size = make_variant_size(stock=5)
    make_order(amount="2000", payment_status=Order.PAID, day=today, variant_size=variant_size, quantity=2)
    make_order(amount="9000", payment_status=Order.UNPAID, day=today)
    make_order(amount="1000", payment_status=Order.FAILED, day=today)
    make_order(amount="3000", payment_status=Order.PAID, day=yesterday)

    client = client_for(make_staff("orders.view_order"))
    response = client.get(
        "/api/admin/finance/report/",
        {"start_date": today.isoformat(), "end_date": today.isoformat()},
    )
    assert response.status_code == 200, response.content
    payload = response.json()
    assert payload["totals"]["today"] == "2000"
    # On Mondays, yesterday belongs to the previous ISO week.
    expected_week = "5000" if today.weekday() > 0 else "2000"
    assert payload["totals"]["week"] == expected_week
    # Yesterday's verified paid order is in the same calendar month.
    assert payload["totals"]["month"] == "5000"
    assert payload["totals"]["year"] == "5000"
    assert payload["comparison"]["current_revenue"] == "2000"
    assert payload["comparison"]["previous_revenue"] == "3000"
    assert payload["best_seller"]["product_name"] == variant_size.variant.product.name
    assert payload["best_seller"]["quantity"] == 2
    assert "customer_phone" not in response.content.decode()
    assert "postal_code" not in response.content.decode()


def test_finance_report_rejects_invalid_comparison_dates(make_staff):
    client = client_for(make_staff("orders.view_order"))
    assert client.get("/api/admin/finance/report/", {"start_date": "bad"}).status_code == 400
    assert client.get(
        "/api/admin/finance/report/",
        {"start_date": "2026-12-10", "end_date": "2026-12-01"},
    ).status_code == 400



def test_finance_report_includes_legacy_paid_orders_without_paid_at(make_staff):
    day = timezone.localdate() - timedelta(days=2)
    order = make_order(
        amount="125000",
        payment_status=Order.PAID,
        day=day,
    )
    Order.objects.filter(pk=order.pk).update(paid_at=None)

    client = client_for(make_staff("orders.view_order"))
    response = client.get(
        "/api/admin/finance/report/",
        {"start_date": day.isoformat(), "end_date": day.isoformat()},
    )

    assert response.status_code == 200, response.content
    payload = response.json()
    assert payload["comparison"]["current_revenue"] == "125000"
