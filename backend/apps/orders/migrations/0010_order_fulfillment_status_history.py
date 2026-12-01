# Add customer-visible fulfillment stages and an append-only transition audit trail.
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def backfill_paid_orders(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    OrderStatusHistory = apps.get_model("orders", "OrderStatusHistory")

    # Only paid orders still in the legacy pending state need an initial
    # fulfillment transition. Never rewind orders already being fulfilled.
    pending_paid_orders = list(
        Order.objects.filter(
            payment_status="paid",
            status="pending",
        ).values_list("pk", "status")
    )
    OrderStatusHistory.objects.bulk_create(
        [
            OrderStatusHistory(
                order_id=order_id,
                previous_status=previous_status,
                new_status="under_review",
                note="Initial paid-order fulfillment status backfill",
            )
            for order_id, previous_status in pending_paid_orders
        ],
        batch_size=500,
    )
    Order.objects.filter(
        payment_status="paid",
        status="pending",
    ).update(status="under_review")


class Migration(migrations.Migration):
    dependencies = [
        ("orders", "0009_order_tipax_collect_on_delivery"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name="order",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending", "Pending payment"),
                    ("under_review", "Under review"),
                    ("confirmed", "Confirmed"),
                    ("shipping", "Shipping"),
                    ("shipped", "Shipped"),
                ],
                default="pending",
                max_length=20,
            ),
        ),
        migrations.CreateModel(
            name="OrderStatusHistory",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("previous_status", models.CharField(max_length=20)),
                ("new_status", models.CharField(choices=[
                    ("pending", "Pending payment"),
                    ("under_review", "Under review"),
                    ("confirmed", "Confirmed"),
                    ("shipping", "Shipping"),
                    ("shipped", "Shipped"),
                ], max_length=20)),
                ("note", models.CharField(blank=True, default="", max_length=200)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("changed_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="order_status_changes", to=settings.AUTH_USER_MODEL)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="status_history", to="orders.order")),
            ],
            options={
                "ordering": ["created_at", "id"],
                "indexes": [models.Index(fields=["order", "created_at"], name="order_status_hist_idx")],
            },
        ),
        migrations.RunPython(backfill_paid_orders, migrations.RunPython.noop),
    ]
