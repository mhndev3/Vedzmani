from django.db import migrations


def disable_main_slideshow(apps, schema_editor):
    Group = apps.get_model("catalog", "HomepageBannerGroup")
    Group.objects.filter(slug="main").update(is_slideshow=False)


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0025_homepage_banner_slideshow"),
    ]

    operations = [
        migrations.RunPython(
            disable_main_slideshow,
            migrations.RunPython.noop,
        ),
    ]
