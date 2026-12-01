"""Atomic staff workflow for creating a product with its colors and size SKUs."""
import json
from pathlib import Path
from uuid import uuid4
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.validators import UniqueValidator
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.views import APIView

from .models import Category, Collection, ColorVariant, Product, Size, VariantSize, VariantSizeMeasurement
from .admin_serializers import ProductAdminSerializer
from .admin_media import upload_variant_image
from apps.inventory.services import adjust_stock
from .product_attributes import clean_optional_marker, clean_product_attributes


class VariantMeasurementInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=80, trim_whitespace=True)
    value = serializers.CharField(max_length=80, trim_whitespace=True, allow_blank=True, required=False, default="")
    unit = serializers.CharField(max_length=30, trim_whitespace=True, allow_blank=True, required=False, default="")


class ProductVariantSizeInputSerializer(serializers.Serializer):
    size = serializers.PrimaryKeyRelatedField(queryset=Size.objects.all())
    stock_quantity = serializers.IntegerField(min_value=0, max_value=2**31 - 1, required=False, default=0)
    measurements = VariantMeasurementInputSerializer(many=True, required=False, default=list)
    # SKU is an internal identifier; staff should not have to invent one in the product form.
    sku = serializers.CharField(
        max_length=64,
        trim_whitespace=True,
        validators=[UniqueValidator(queryset=VariantSize.objects.all())],
        required=False,
        allow_blank=True,
        default="",
    )


class ProductColorInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=60, trim_whitespace=True)
    image_count = serializers.IntegerField(min_value=0, max_value=8, required=False, default=0)
    slug = serializers.SlugField(max_length=80, required=False, allow_blank=True, default="")
    hex_color = serializers.RegexField(
        regex=r"^#[0-9A-Fa-f]{6}$", required=False, allow_blank=True, default=""
    )
    sizes = ProductVariantSizeInputSerializer(many=True, allow_empty=False)


class ProductWithVariantsInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, trim_whitespace=True)
    slug = serializers.SlugField(max_length=220, required=False, allow_blank=True, default="")
    description = serializers.CharField(required=False, allow_blank=True, default="")
    attributes = serializers.JSONField(required=False, default=dict)
    price = serializers.DecimalField(max_digits=14, decimal_places=0, min_value=1)
    sale_price = serializers.DecimalField(
        max_digits=14, decimal_places=0, min_value=1, required=False, allow_null=True
    )
    discount_percent = serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=Decimal("0"), max_value=Decimal("99.99"),
        required=False, allow_null=True,
    )
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.filter(is_active=True))
    collections = serializers.PrimaryKeyRelatedField(
        queryset=Collection.objects.filter(is_active=True), many=True, required=False
    )
    colors = ProductColorInputSerializer(many=True, allow_empty=False)

    def validate_description(self, value):
        return clean_optional_marker(value)

    def validate(self, attrs):
        attrs["attributes"] = clean_product_attributes(attrs["category"], attrs.get("attributes", {}))
        if not attrs.get("slug"):
            attrs["slug"] = f"product-{uuid4().hex[:16]}"
        discount_percent = attrs.pop("discount_percent", None)
        if discount_percent is not None:
            if discount_percent == 0:
                attrs["sale_price"] = None
            else:
                attrs["sale_price"] = (
                    attrs["price"] * (Decimal("100") - discount_percent) / Decimal("100")
                ).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        sale_price = attrs.get("sale_price")
        if sale_price is not None and (sale_price >= attrs["price"] or sale_price < 1):
            raise serializers.ValidationError({"sale_price": "قیمت با تخفیف باید کمتر از قیمت اصلی باشد."})

        colors = attrs["colors"]
        for color in colors:
            if not color.get("slug"):
                color["slug"] = f"color-{uuid4().hex[:16]}"
        color_slugs = [color["slug"] for color in colors]
        if len(color_slugs) != len(set(color_slugs)):
            raise serializers.ValidationError({"colors": "شناسه انگلیسی رنگ‌ها نباید تکراری باشد."})

        submitted_skus = [
            size["sku"].strip()
            for color in colors
            for size in color["sizes"]
            if size.get("sku", "").strip()
        ]
        if len(submitted_skus) != len(set(submitted_skus)):
            raise serializers.ValidationError({"colors": "SKUها باید در کل محصول یکتا باشند."})

        for color in colors:
            size_ids = [item["size"].pk for item in color["sizes"]]
            if len(size_ids) != len(set(size_ids)):
                raise serializers.ValidationError({"colors": "هر سایز فقط یک‌بار برای هر رنگ قابل ثبت است."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        colors_data = validated_data.pop("colors")
        collections = validated_data.pop("collections", [])
        product = Product.objects.create(**validated_data)
        product.collections.set(collections)

        for color_position, color_data in enumerate(colors_data):
            sizes_data = color_data.pop("sizes")
            color_data.pop("image_count", None)
            color = ColorVariant.objects.create(
                product=product,
                position=color_position,
                **color_data,
            )
            for size_data in sizes_data:
                sku = size_data.get("sku", "").strip()
                if not sku:
                    base_sku = f"VZ-{product.pk}-{color.pk}-{size_data['size'].pk}"
                    sku = base_sku
                    suffix = 1
                    while VariantSize.objects.filter(sku=sku).exists():
                        sku = f"{base_sku}-{suffix}"
                        suffix += 1
                initial_stock = size_data.pop("stock_quantity", 0)
                measurements = size_data.pop("measurements", [])
                variant_size = VariantSize.objects.create(variant=color, size=size_data["size"], sku=sku)
                measurement_rows = [
                    VariantSizeMeasurement(variant_size=variant_size, position=position, **measurement)
                    for position, measurement in enumerate(measurements)
                    if measurement["name"].strip() and measurement["value"].strip()
                ]
                if measurement_rows:
                    VariantSizeMeasurement.objects.bulk_create(measurement_rows)
                if initial_stock:
                    adjust_stock(
                        variant_size_id=variant_size.pk,
                        quantity_change=initial_stock,
                        reason="موجودی اولیه هنگام ثبت محصول",
                        created_by=self.context["request"].user,
                    )
        return product

    def to_representation(self, instance):
        result = ProductAdminSerializer(instance).data
        result["colors"] = [
            {
                "id": color.pk,
                "name": color.name,
                "slug": color.slug,
                "product_code": color.product_code,
                "hex_color": color.hex_color,
                "is_active": color.is_active,
                "sizes": [
                    {
                        "id": item.pk,
                        "size": item.size_id,
                        "sku": item.sku,
                        "stock_quantity": item.stock_quantity,
                        "is_active": item.is_active,
                    }
                    for item in color.sizes.select_related("size").all()
                ],
            }
            for color in instance.color_variants.order_by("position", "id")
        ]
        return result


class ProductWithVariantsCreateView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, FormParser, MultiPartParser]
    MAX_TOTAL_IMAGE_BYTES = 24 * 1024 * 1024
    MAX_TOTAL_IMAGES = 20

    def post(self, request):
        user = request.user
        required_permissions = (
            "catalog.add_product",
            "catalog.add_colorvariant",
            "catalog.add_variantsize",
            "catalog.view_variantsize",
            "inventory.add_inventoryadjustment",
        )
        if not user.is_active or not user.is_staff or not all(
            user.has_perm(permission) for permission in required_permissions
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)

        raw_data = request.data
        if "workspace" in request.data:
            try:
                raw_data = json.loads(request.data["workspace"])
            except (TypeError, ValueError):
                return Response(
                    {"workspace": "ساختار اطلاعات محصول معتبر نیست."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if not isinstance(raw_data, dict):
            return Response({"detail": "اطلاعات محصول معتبر نیست."}, status=status.HTTP_400_BAD_REQUEST)

        serializer = ProductWithVariantsInputSerializer(data=raw_data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        image_counts = [color["image_count"] for color in serializer.validated_data["colors"]]
        image_count = sum(image_counts)
        uploads = list(request.FILES.values())
        if image_count != len(uploads) or image_count > self.MAX_TOTAL_IMAGES:
            return Response(
                {"images": "تعداد تصاویر ارسالی با پیش‌نویس رنگ‌ها مطابقت ندارد یا بیش از حد مجاز است."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if sum(upload.size for upload in uploads) > self.MAX_TOTAL_IMAGE_BYTES:
            return Response(
                {"images": "حجم مجموع تصاویر این محصول نباید بیشتر از ۲۴ مگابایت باشد."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if image_count and not user.has_perm("catalog.add_variantimage"):
            return Response(status=status.HTTP_403_FORBIDDEN)

        created_storage_keys = []
        try:
            with transaction.atomic():
                product = serializer.save()
                colors = list(product.color_variants.order_by("position", "id"))
                for color_index, color in enumerate(colors):
                    for image_index in range(image_counts[color_index]):
                        upload = request.FILES.get(f"image_{color_index}_{image_index}")
                        if upload is None:
                            raise serializers.ValidationError({"images": "یکی از فایل‌های تصویر ارسال نشده است."})
                        image = upload_variant_image(
                            variant_id=color.pk,
                            upload=upload,
                            alt_text=f"{product.name} · {color.name} · تصویر {image_index + 1}",
                        )
                        created_storage_keys.extend(
                            key for key in (
                                image.storage_key,
                                image.thumbnail_storage_key,
                                image.display_storage_key,
                            ) if key
                        )
        except IntegrityError:
            for key in created_storage_keys:
                (Path(settings.MEDIA_ROOT) / key).unlink(missing_ok=True)
            return Response(
                {"detail": "یکی از شناسه‌ها یا SKUها قبلاً ثبت شده است؛ اطلاعات را بررسی کنید."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            # Image bytes are written outside the database transaction; remove them if any
            # later image or database operation rolls back the product creation.
            for key in created_storage_keys:
                (Path(settings.MEDIA_ROOT) / key).unlink(missing_ok=True)
            raise
        return Response(serializer.to_representation(product), status=status.HTTP_201_CREATED)
