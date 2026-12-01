from django.db import migrations, models
from django.db.models import F


def backfill_paid_at(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    # Legacy orders do not have a verified-payment timestamp; created_at is the
    # only safe historical approximation and must not be presented as exact.
    Order.objects.filter(payment_status="paid", paid_at__isnull=True).update(paid_at=F("created_at"))


class Migration(migrations.Migration):
    dependencies = [
        ("orders", "0011_order_recipient_profile_snapshot"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="paid_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RunPython(backfill_paid_at, migrations.RunPython.noop),
    ]
