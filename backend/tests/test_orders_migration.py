"""Migration compatibility tests for legacy order data and fulfillment backfills."""

from decimal import Decimal

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

BEFORE = [("orders", "0001_initial")]
BEFORE_FULFILLMENT = [("orders", "0009_order_tipax_collect_on_delivery")]


@pytest.mark.django_db(transaction=True)
def test_existing_order_survives_the_delivery_details_migration():
    latest = MigrationExecutor(connection).loader.graph.leaf_nodes()
    try:
        executor = MigrationExecutor(connection)
        executor.migrate(BEFORE)
        old_apps = executor.loader.project_state(BEFORE).apps
        old_user = old_apps.get_model("accounts", "User").objects.create(phone="+989120000077")
        old_order = old_apps.get_model("orders", "Order").objects.create(
            user=old_user, customer_phone=old_user.phone, total=Decimal("100")
        )
        assert not hasattr(old_order, "postal_code")  # really the pre-migration model

        executor = MigrationExecutor(connection)
        executor.migrate(latest)
        new_apps = executor.loader.project_state(latest).apps
        migrated = new_apps.get_model("orders", "Order").objects.get(pk=old_order.pk)

        assert [migrated.recipient_name, migrated.province, migrated.city, migrated.address, migrated.postal_code] == [
            "", "", "", "", "",
        ]
        assert migrated.payment_status == "unpaid"
        assert migrated.status == "pending" and migrated.total == Decimal("100")
        assert migrated.customer_phone == "+989120000077"
        assert migrated.paid_at is None
    finally:
        MigrationExecutor(connection).migrate(latest)


@pytest.mark.django_db(transaction=True)
def test_fulfillment_backfill_only_advances_paid_pending_orders():
    latest = MigrationExecutor(connection).loader.graph.leaf_nodes()
    try:
        executor = MigrationExecutor(connection)
        executor.migrate(BEFORE_FULFILLMENT)
        old_apps = executor.loader.project_state(BEFORE_FULFILLMENT).apps
        User = old_apps.get_model("accounts", "User")
        Order = old_apps.get_model("orders", "Order")
        user = User.objects.create(phone="+989120000078")

        pending_paid = Order.objects.create(
            user=user, customer_phone=user.phone, total=Decimal("100"),
            payment_status="paid", status="pending",
        )
        confirmed_paid = Order.objects.create(
            user=user, customer_phone=user.phone, total=Decimal("200"),
            payment_status="paid", status="confirmed",
        )
        shipping_paid = Order.objects.create(
            user=user, customer_phone=user.phone, total=Decimal("300"),
            payment_status="paid", status="shipping",
        )
        shipped_paid = Order.objects.create(
            user=user, customer_phone=user.phone, total=Decimal("400"),
            payment_status="paid", status="shipped",
        )
        pending_unpaid = Order.objects.create(
            user=user, customer_phone=user.phone, total=Decimal("500"),
            payment_status="unpaid", status="pending",
        )

        executor = MigrationExecutor(connection)
        executor.migrate(latest)
        new_apps = executor.loader.project_state(latest).apps
        NewOrder = new_apps.get_model("orders", "Order")
        OrderStatusHistory = new_apps.get_model("orders", "OrderStatusHistory")

        expected_statuses = {
            pending_paid.pk: "under_review",
            confirmed_paid.pk: "confirmed",
            shipping_paid.pk: "shipping",
            shipped_paid.pk: "shipped",
            pending_unpaid.pk: "pending",
        }
        for order_id, expected_status in expected_statuses.items():
            migrated = NewOrder.objects.get(pk=order_id)
            assert migrated.status == expected_status

        # Historical payment verification times are unavailable. Keep them
        # NULL rather than inventing a timestamp from order creation time.
        for order_id in [
            pending_paid.pk,
            confirmed_paid.pk,
            shipping_paid.pk,
            shipped_paid.pk,
        ]:
            assert NewOrder.objects.get(pk=order_id).paid_at is None

        history = list(
            OrderStatusHistory.objects.filter(order_id=pending_paid.pk).values(
                "previous_status", "new_status", "note"
            )
        )
        assert history == [{
            "previous_status": "pending",
            "new_status": "under_review",
            "note": "Initial paid-order fulfillment status backfill",
        }]
        assert not OrderStatusHistory.objects.filter(
            order_id__in=[
                confirmed_paid.pk,
                shipping_paid.pk,
                shipped_paid.pk,
                pending_unpaid.pk,
            ]
        ).exists()
    finally:
        MigrationExecutor(connection).migrate(latest)
