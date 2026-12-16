"""Staff-only draft and public published storefront theme endpoints."""
import re

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import StorefrontTheme, StorefrontThemeRevision, default_storefront_theme_settings


def theme_snapshot(theme):
    return {
        "draft_settings": theme.draft_settings,
        "published_settings": theme.published_settings,
        "published_at": theme.published_at.isoformat() if theme.published_at else None,
    }


def record_theme_revision(theme, actor, action):
    return StorefrontThemeRevision.objects.create(
        theme=theme,
        snapshot=theme_snapshot(theme),
        action=action,
        created_by=actor if getattr(actor, "is_authenticated", False) else None,
    )


class StorefrontThemeRevisionSerializer(serializers.ModelSerializer):
    created_by_label = serializers.SerializerMethodField()

    class Meta:
        model = StorefrontThemeRevision
        fields = ["id", "action", "snapshot", "created_by_label", "created_at"]
        read_only_fields = fields

    def get_created_by_label(self, obj):
        if obj.created_by is None:
            return "سیستم"
        return obj.created_by.phone or obj.created_by.get_username()


class StorefrontThemeSettingsSerializer(serializers.Serializer):
    settings = serializers.JSONField()

    def validate_settings(self, value):
        allowed = {
            "mode", "palette", "primary", "primary_foreground", "accent", "accent_foreground",
            "font", "radius", "motion", "pages",
        }
        if not isinstance(value, dict) or set(value) - allowed:
            raise serializers.ValidationError("ساختار تنظیمات قالب معتبر نیست.")
        # Older saved drafts and clients may not contain the new mode field.
        defaults = default_storefront_theme_settings()
        value = {**defaults, **value}
        palette_defaults = defaults["palette"]
        palette = value.get("palette", {})
        if not isinstance(palette, dict) or set(palette) - {"light", "dark"}:
            raise serializers.ValidationError({"palette": "ساختار پالت رنگ معتبر نیست."})
        clean_palette = {}
        palette_keys = set(palette_defaults["light"])
        for mode in ("light", "dark"):
            colors = palette.get(mode, {})
            if not isinstance(colors, dict) or set(colors) - palette_keys:
                raise serializers.ValidationError({"palette": f"پالت حالت {mode} معتبر نیست."})
            merged = {**palette_defaults[mode], **colors}
            for key, color in merged.items():
                if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
                    raise serializers.ValidationError({"palette": f"کد رنگ {key} در حالت {mode} معتبر نیست."})
            clean_palette[mode] = merged
        value["palette"] = clean_palette
        pages = value.get("pages", {})
        if not isinstance(pages, dict) or len(pages) > 60:
            raise serializers.ValidationError({"pages": "تنظیمات صفحه‌ها معتبر نیست."})
        clean_pages = {}
        for page_path, page_settings in pages.items():
            if (
                not isinstance(page_path, str)
                or len(page_path) > 180
                or not (page_path == "/*" or re.fullmatch(r"/(?:[A-Za-z0-9_-]+(?:/[A-Za-z0-9_*-]+)*)?", page_path))
                or ".." in page_path
                or not isinstance(page_settings, dict)
                or set(page_settings) - {"background_color", "background_image"}
            ):
                raise serializers.ValidationError({"pages": "مسیر یا تنظیمات یکی از صفحه‌ها معتبر نیست."})
            clean_page = {}
            color = page_settings.get("background_color")
            if color:
                if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
                    raise serializers.ValidationError({"pages": f"رنگ پس‌زمینه صفحه {page_path} معتبر نیست."})
                clean_page["background_color"] = color
            image = page_settings.get("background_image", "")
            if image:
                if (
                    not isinstance(image, str)
                    or len(image) > 2048
                    or not (image.startswith("https://") or image.startswith("/media/"))
                    or any(char.isspace() for char in image)
                    or any(char in image for char in ('"', "'", "\\", "(", ")"))
                ):
                    raise serializers.ValidationError({"pages": f"نشانی تصویر پس‌زمینه صفحه {page_path} معتبر نیست."})
                clean_page["background_image"] = image
            clean_pages[page_path] = clean_page
        value["pages"] = clean_pages
        for key in ("primary", "primary_foreground", "accent", "accent_foreground"):
            if not isinstance(value[key], str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value[key]):
                raise serializers.ValidationError({key: "رنگ باید کد HEX شش‌رقمی باشد."})
        choices = {
            "mode": {"light", "dark"},
            "font": {"system", "persian-modern", "classic"},
            "radius": {"compact", "medium", "rounded"},
            "motion": {"none", "subtle", "standard"},
        }
        for key, allowed in choices.items():
            if value[key] not in allowed:
                raise serializers.ValidationError({key: "مقدار انتخاب‌شده پشتیبانی نمی‌شود."})
        return value


class StaffThemePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
            return False
        permission = "catalog.view_storefronttheme" if request.method == "GET" else "catalog.change_storefronttheme"
        return user.has_perm(permission)


class StorefrontThemeRevisionView(APIView):
    permission_classes = [StaffThemePermission]

    @transaction.atomic
    def get(self, request):
        theme, created = StorefrontTheme.objects.get_or_create(pk=1)
        if created:
            record_theme_revision(theme, request.user, StorefrontThemeRevision.ACTION_BASELINE)
        rows = theme.revisions.select_related("created_by").all()
        return Response(StorefrontThemeRevisionSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        revision_id = request.data.get("revision_id")
        if not str(revision_id or "").isdigit():
            return Response({"revision_id": "شناسه نسخه معتبر نیست."}, status=status.HTTP_400_BAD_REQUEST)
        theme, _ = StorefrontTheme.objects.get_or_create(pk=1)
        revision = theme.revisions.filter(pk=int(revision_id)).first()
        if revision is None:
            return Response({"revision_id": "نسخه انتخاب‌شده معتبر نیست."}, status=status.HTTP_400_BAD_REQUEST)
        settings = revision.snapshot.get("draft_settings")
        validator = StorefrontThemeSettingsSerializer(data={"settings": settings})
        validator.is_valid(raise_exception=True)
        theme.draft_settings = validator.validated_data["settings"]
        theme.updated_by = request.user
        theme.save(update_fields=["draft_settings", "updated_by", "updated_at"])
        record_theme_revision(theme, request.user, StorefrontThemeRevision.ACTION_ROLLBACK)
        return Response({"draft_settings": theme.draft_settings, "published_settings": theme.published_settings})


class StorefrontThemeAdminView(APIView):
    permission_classes = [StaffThemePermission]

    def get_object(self, create=False):
        theme = StorefrontTheme.objects.filter(pk=1).first()
        if theme is None and create:
            theme, was_created = StorefrontTheme.objects.get_or_create(pk=1)
            if was_created:
                record_theme_revision(theme, None, StorefrontThemeRevision.ACTION_BASELINE)
        return theme

    def get(self, request):
        theme = self.get_object()
        defaults = default_storefront_theme_settings()
        def merge_settings(saved):
            merged = {**defaults, **(saved or {})}
            saved_palette = (saved or {}).get("palette", {})
            merged["palette"] = {
                mode: {**defaults["palette"][mode], **saved_palette.get(mode, {})}
                for mode in ("light", "dark")
            }
            return merged
        return Response({
            "draft_settings": merge_settings(theme.draft_settings) if theme else defaults,
            "published_settings": merge_settings(theme.published_settings) if theme else defaults,
            "updated_at": theme.updated_at if theme else None,
            "published_at": theme.published_at if theme else None,
        })

    @transaction.atomic
    def patch(self, request):
        serializer = StorefrontThemeSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        theme = self.get_object(create=True)
        theme.draft_settings = serializer.validated_data["settings"]
        theme.updated_by = request.user
        theme.save(update_fields=["draft_settings", "updated_by", "updated_at"])
        record_theme_revision(theme, request.user, StorefrontThemeRevision.ACTION_DRAFT)
        return Response({"draft_settings": theme.draft_settings, "updated_at": theme.updated_at})

    @transaction.atomic
    def post(self, request):
        if request.data.get("action") != "publish":
            return Response({"detail": "عملیات معتبر نیست."}, status=status.HTTP_400_BAD_REQUEST)
        theme = self.get_object(create=True)
        theme.published_settings = theme.draft_settings
        theme.published_at = timezone.now()
        theme.updated_by = request.user
        theme.save(update_fields=["published_settings", "published_at", "updated_by", "updated_at"])
        record_theme_revision(theme, request.user, StorefrontThemeRevision.ACTION_PUBLISHED)
        return Response({
            "published_settings": theme.published_settings,
            "published_at": theme.published_at,
        })


class StorefrontThemePublicView(APIView):
    authentication_classes = []
    permission_classes = []

    def get(self, request):
        settings = StorefrontTheme.objects.filter(pk=1).values_list("published_settings", flat=True).first()
        return Response({"settings": {**default_storefront_theme_settings(), **(settings or {})}})
