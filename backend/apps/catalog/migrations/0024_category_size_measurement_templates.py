from django.db import migrations, models


UPPER_BODY_FIELDS = [
    {"name": "Shoulder", "unit": "سانتی‌متر"},
    {"name": "Chest", "unit": "سانتی‌متر"},
    {"name": "Length", "unit": "سانتی‌متر"},
]
TROUSER_FIELDS = [
    {"name": "Waist", "unit": ""},
    {"name": "Hip", "unit": ""},
    {"name": "Inseam", "unit": ""},
    {"name": "Rise", "unit": ""},
    {"name": "Hem", "unit": ""},
    {"name": "Total length", "unit": ""},
]


def seed_category_measurement_fields(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    database = schema_editor.connection.alias
    upper_slugs = {"sweatshirts", "hoodies", "knitwear", "leather-jackets"}
    trouser_slugs = {"jeans", "joggers", "trousers", "pants"}
    for slug in upper_slugs:
        Category.objects.using(database).filter(slug=slug).update(measurement_fields=UPPER_BODY_FIELDS)
    for slug in trouser_slugs:
        Category.objects.using(database).filter(slug=slug).update(measurement_fields=TROUSER_FIELDS)
    Category.objects.using(database).filter(slug__icontains="vest").update(measurement_fields=UPPER_BODY_FIELDS)


class Migration(migrations.Migration):
    dependencies = [("catalog", "0023_admin_catalog_homepage_usability")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="measurement_fields",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.RunPython(seed_category_measurement_fields, migrations.RunPython.noop),
    ]
