from django.db import migrations, models


def consolidate_homepage_banners(apps, schema_editor):
    Group = apps.get_model("catalog", "HomepageBannerGroup")
    Banner = apps.get_model("catalog", "HomepageBanner")
    Revision = apps.get_model("catalog", "HomepageBannerRevision")

    main, _ = Group.objects.get_or_create(
        slug="main",
        defaults={"name": "بنرهای صفحه اصلی", "position": 0, "is_active": True, "is_slideshow": False},
    )
    ordered = list(
        Banner.objects.select_related("group").order_by("group__position", "group_id", "position", "id")
    )
    for position, banner in enumerate(ordered):
        banner.group_id = main.pk
        banner.position = position
    if ordered:
        Banner.objects.bulk_update(ordered, ["group", "position"])

    Group.objects.exclude(pk=main.pk).update(is_active=False)
    Group.objects.filter(pk=main.pk).update(is_active=True)

    for revision in Revision.objects.all().iterator():
        snapshot = dict(revision.snapshot or {})
        if snapshot.get("group") != main.pk:
            snapshot["group"] = main.pk
            revision.snapshot = snapshot
            revision.save(update_fields=["snapshot"])


class Migration(migrations.Migration):
    dependencies = [("catalog", "0024_category_size_measurement_templates")]

    operations = [
        migrations.AddField(
            model_name="homepagebannergroup",
            name="is_slideshow",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(consolidate_homepage_banners, migrations.RunPython.noop),
    ]
