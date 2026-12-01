from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("orders", "0010_order_fulfillment_status_history"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="recipient_first_name",
            field=models.CharField(blank=True, default="", max_length=150),
        ),
        migrations.AddField(
            model_name="order",
            name="recipient_last_name",
            field=models.CharField(blank=True, default="", max_length=150),
        ),
        migrations.AddField(
            model_name="order",
            name="national_code",
            field=models.CharField(blank=True, default="", max_length=10),
        ),
        migrations.AddConstraint(
            model_name="order",
            constraint=models.CheckConstraint(
                condition=models.Q(national_code="") | models.Q(national_code__regex=r"^[0-9]{10}$"),
                name="order_national_code_10_digits",
            ),
        ),
    ]
