from rest_framework import serializers

from .models import Category, ColorVariant, Product, ProductSizeMeasurement, VariantImage, VariantSize
from .storage import public_image_url
from .product_attributes import clean_optional_marker


class VariantImageSerializer(serializers.ModelSerializer):
    url = serializers.CharField(read_only=True)
    thumbnail_url = serializers.SerializerMethodField()
    display_url = serializers.SerializerMethodField()

    class Meta:
        model = VariantImage
        fields = ["url", "thumbnail_url", "display_url", "alt_text", "position", "is_primary", "width", "height"]

    def get_thumbnail_url(self, obj: VariantImage) -> str:
        return public_image_url(obj.thumbnail_storage_key or obj.storage_key)

    def get_display_url(self, obj: VariantImage) -> str:
        return public_image_url(obj.display_storage_key or obj.storage_key)


class ProductSizeMeasurementSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductSizeMeasurement
        fields = ["name", "value", "unit"]


class VariantSizeSerializer(serializers.ModelSerializer):
    size = serializers.CharField(source="size.code")
    label = serializers.CharField(source="size.label")
    in_stock = serializers.SerializerMethodField()
    stock_quantity = serializers.IntegerField(read_only=True)
    measurements = serializers.SerializerMethodField()
    size_description = serializers.SerializerMethodField()

    class Meta:
        model = VariantSize
        fields = ["id", "size", "label", "sku", "in_stock", "stock_quantity", "measurements", "size_description"]

    def get_in_stock(self, obj: VariantSize) -> bool:
        return obj.stock_quantity > 0

    def get_measurements(self, obj: VariantSize):
        # Exact color + size rows win; otherwise fall back to the product + size rows shared by all colors.
        own = list(obj.measurements.all())
        rows = own if own else self.context.get("product_measurements_by_size", {}).get(obj.size_id, [])
        return [
            {
                "name": clean_optional_marker(item.name),
                "value": clean_optional_marker(item.value),
                "unit": clean_optional_marker(item.unit),
            }
            for item in rows
            if clean_optional_marker(item.name) and clean_optional_marker(item.value)
        ]

    def get_size_description(self, obj: VariantSize) -> str:
        # Exact color + size wins; otherwise fall back to the product + size description.
        specific = getattr(obj, "description", None)
        if specific and clean_optional_marker(specific.description):
            return clean_optional_marker(specific.description)
        descriptions_by_size = self.context.get("product_size_descriptions_by_size", {})
        return clean_optional_marker(descriptions_by_size.get(obj.size_id, ""))


class ColorVariantSerializer(serializers.ModelSerializer):
    images = VariantImageSerializer(many=True, read_only=True)
    sizes = VariantSizeSerializer(many=True, read_only=True)

    class Meta:
        model = ColorVariant
        fields = ["id", "name", "slug", "product_code", "hex_color", "images", "sizes"]
        read_only_fields = ["product_code"]


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["name", "slug"]


class ProductDetailCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["name", "slug", "product_fields"]


class ProductDetailSerializer(serializers.ModelSerializer):
    category = ProductDetailCategorySerializer(read_only=True)
    colors = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    attributes = serializers.SerializerMethodField()
    code = serializers.CharField(source="product_code", read_only=True, allow_null=True)

    def get_description(self, obj: Product):
        return clean_optional_marker(obj.description)

    def get_attributes(self, obj: Product):
        allowed = {field["key"] for field in (obj.category.product_fields or [])}
        return {
            key: clean_optional_marker(value)
            for key, value in (obj.attributes or {}).items()
            if key in allowed and clean_optional_marker(value) != ""
        }

    class Meta:
        model = Product
        fields = ["id", "name", "slug", "code", "description", "attributes", "price", "sale_price", "category", "colors"]

    def get_colors(self, obj: Product):
        measurements_by_size = {}
        for measurement in obj.size_measurements.all():
            measurements_by_size.setdefault(measurement.size_id, []).append(measurement)
        descriptions_by_size = {
            description.size_id: description.description
            for description in obj.size_descriptions.all()
        }
        nested_context = {
            **self.context,
            "product_measurements_by_size": measurements_by_size,
            "product_size_descriptions_by_size": descriptions_by_size,
        }
        return ColorVariantSerializer(
            obj.color_variants.all(), many=True, context=nested_context
        ).data


class ColorSwatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = ColorVariant
        fields = ["name", "slug", "hex_color"]


class ProductCardColorSerializer(serializers.ModelSerializer):
    """Color option and its ordered, color-owned gallery for a single product card."""

    images = VariantImageSerializer(many=True, read_only=True)
    in_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = ColorVariant
        fields = ["id", "name", "slug", "product_code", "hex_color", "images", "in_stock"]


class ProductListSerializer(serializers.ModelSerializer):
    """Product-card representation: one representative image, color swatches, stock flag.

    Relies on annotations/prefetch set up by `filters.build_product_queryset` and the list view.
    """

    category = CategorySerializer(read_only=True)
    code = serializers.CharField(source="product_code", read_only=True, allow_null=True)
    in_stock = serializers.BooleanField(read_only=True)
    image = serializers.SerializerMethodField()
    colors = ProductCardColorSerializer(source="active_colors", many=True, read_only=True)

    class Meta:
        model = Product
        fields = ["id", "name", "slug", "code", "price", "sale_price", "category", "in_stock", "image", "colors"]

    def get_image(self, obj: Product):
        if not obj.image_key:
            return None
        image_key = obj.image_key
        return {
            "url": public_image_url(image_key),
            "thumbnail_url": public_image_url(obj.image_thumbnail_key or image_key),
            "alt_text": obj.image_alt,
            "width": obj.image_width,
            "height": obj.image_height,
        }


class VariantProductListSerializer(serializers.ModelSerializer):
    """One catalog card per color; every displayed asset and stock flag belongs to this variant."""
    id = serializers.IntegerField(source="product_id", read_only=True)
    variant_id = serializers.IntegerField(source="pk", read_only=True)
    name = serializers.CharField(source="product.name", read_only=True)
    slug = serializers.CharField(source="product.slug", read_only=True)
    code = serializers.CharField(source="product_code", read_only=True, allow_null=True)
    price = serializers.DecimalField(source="product.price", max_digits=14, decimal_places=0, read_only=True)
    sale_price = serializers.DecimalField(source="product.sale_price", max_digits=14, decimal_places=0, read_only=True, allow_null=True)
    category = CategorySerializer(source="product.category", read_only=True)
    color = serializers.SerializerMethodField()
    in_stock = serializers.BooleanField(read_only=True)
    image = serializers.SerializerMethodField()

    class Meta:
        model = ColorVariant
        fields = [
            "id", "variant_id", "name", "slug", "code", "price", "sale_price",
            "category", "color", "in_stock", "image",
        ]

    def get_color(self, obj: ColorVariant):
        return {"name": obj.name, "slug": obj.slug, "hex_color": obj.hex_color}

    def get_image(self, obj: ColorVariant):
        if not obj.image_key:
            return None
        image_key = obj.image_key
        return {
            "url": public_image_url(image_key),
            "thumbnail_url": public_image_url(obj.image_thumbnail_key or image_key),
            "alt_text": obj.image_alt,
            "width": obj.image_width,
            "height": obj.image_height,
        }
