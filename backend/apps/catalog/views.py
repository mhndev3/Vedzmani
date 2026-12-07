from django.db.models import Exists, Min, OuterRef, Prefetch, Q
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache

from .models import Category, Collection, ColorVariant, Favorite, Product, ProductSizeMeasurement, Size, VariantImage, VariantSize
from .filters import CatalogQuerySerializer, active_card_colors_queryset, active_colors_queryset, build_product_queryset, build_variant_queryset
from .pagination import CatalogPagination
from .storage import public_image_url
from .serializers import ProductDetailSerializer, ProductListSerializer, VariantProductListSerializer


class NavigationCategoriesView(APIView):
    """All active store categories for public navigation, including categories without products."""

    authentication_classes: list = []
    permission_classes: list = []

    def get(self, request):
        categories = Category.objects.filter(is_active=True).order_by("position", "name", "id")
        return Response(list(categories.values("id", "name", "slug")))


class ProductDetailView(RetrieveAPIView):
    """Public read of one active product with active colors, images and sizes.

    Fixed query count regardless of variant count (select_related + prefetch).
    """

    serializer_class = ProductDetailSerializer
    lookup_field = "slug"
    authentication_classes: list = []
    permission_classes: list = []

    def get_queryset(self):
        variants = ColorVariant.objects.filter(is_active=True).prefetch_related(
            Prefetch(
                "images",
                queryset=VariantImage.objects.filter(is_active=True).order_by("-is_primary", "position", "id"),
            ),
            Prefetch(
                "sizes",
                queryset=VariantSize.objects.filter(is_active=True).select_related("size").prefetch_related("description", "measurements"),
            ),
        )
        return (
            Product.objects.filter(is_active=True, category__is_active=True)
            .select_related("category")
            .prefetch_related(
                Prefetch("color_variants", queryset=variants),
                Prefetch(
                    "size_measurements",
                    queryset=ProductSizeMeasurement.objects.order_by("size__position", "position", "id"),
                ),
                "size_descriptions",
            )
        )


class ProductListView(ListAPIView):
    """Public, paginated listing of active products with search, filters and whitelisted sorting.

    All filtering/sorting is in SQL; per page: 1 count + 1 products + 1 color variants query + 1 ordered gallery query.
    """

    serializer_class = ProductListSerializer
    pagination_class = CatalogPagination
    authentication_classes: list = []
    permission_classes: list = []

    def get_queryset(self):
        params = CatalogQuerySerializer(data=self.request.query_params, partial=True)
        params.is_valid(raise_exception=True)
        return build_product_queryset(params.validated_data).prefetch_related(
            Prefetch("color_variants", queryset=active_card_colors_queryset(), to_attr="active_colors")
        )


class FilterOptionsView(APIView):
    """Public filter vocabulary for the storefront: only values that exist on published products.

    Fixed cost: 5 queries (catalog categories, homepage categories, collections, colors, sizes), no per-product work.
    """

    authentication_classes: list = []
    permission_classes: list = []

    def get(self, request):
        # Keep the category vocabulary global so customers can switch categories,
        # while scoping dependent facets (collections, colors and sizes) to the
        # selected category set.
        category_slugs = [
            slug.strip()
            for raw in request.query_params.getlist("category")
            for slug in raw.split(",")
            if slug.strip()
        ][:10]
        published_products = Product.objects.filter(is_active=True, category__is_active=True)
        live_variants = ColorVariant.objects.filter(
            is_active=True, product__is_active=True, product__category__is_active=True
        )
        if category_slugs:
            live_variants = live_variants.filter(product__category__slug__in=category_slugs)
        categories = (
            Category.objects.filter(is_active=True)
            .filter(Exists(published_products.filter(category=OuterRef("pk"))))
            .order_by("position", "name", "id")
            .values("id", "name", "slug", "image")
        )
        homepage_categories = (
            Category.objects.filter(is_active=True, is_homepage_featured=True)
            .order_by("homepage_position", "id")
            .values("id", "name", "slug", "image")
        )
        collection_products = Product.collections.through.objects.filter(
            product__is_active=True,
            product__category__is_active=True,
        )
        if category_slugs:
            collection_products = collection_products.filter(product__category__slug__in=category_slugs)
        collections = (
            Collection.objects.filter(is_active=True)
            .filter(Exists(collection_products.filter(collection_id=OuterRef("pk"))))
            .order_by("position", "name", "id")
            .values("name", "slug")
        )
        colors = (
            live_variants.order_by()
            .values("slug")
            .annotate(name=Min("name"), hex_color=Min("hex_color", filter=~Q(hex_color="")))
            .order_by("name", "slug")
            .values("name", "slug", "hex_color")
        )
        live_sizes = VariantSize.objects.filter(
            is_active=True,
            stock_quantity__gt=0,
            variant__is_active=True,
            variant__product__is_active=True,
            variant__product__category__is_active=True,
        )
        if category_slugs:
            live_sizes = live_sizes.filter(variant__product__category__slug__in=category_slugs)
        sizes = (
            Size.objects.filter(Exists(live_sizes.filter(size=OuterRef("pk"))))
            .order_by("position", "code")
            .values("code", "label")
        )
        return Response(
            {
                "categories": [
                    {
                        "id": category["id"],
                        "name": category["name"],
                        "slug": category["slug"],
                        "image": {
                            "url": public_image_url(category["image"]),
                            "thumbnail_url": public_image_url(category["image"]),
                            "alt_text": category["name"],
                        } if category["image"] else None,
                    }
                    for category in categories
                ],
                "homepage_categories": [
                    {
                        "id": category["id"],
                        "name": category["name"],
                        "slug": category["slug"],
                        "image": {
                            "url": public_image_url(category["image"]),
                            "thumbnail_url": public_image_url(category["image"]),
                            "alt_text": category["name"],
                        } if category["image"] else None,
                    }
                    for category in homepage_categories
                ],
                "collections": list(collections),
                "colors": list(colors),
                "sizes": list(sizes),
            }
        )


@method_decorator(never_cache, name="dispatch")
class FavoriteListView(APIView):
    """List and create favorites for the authenticated customer only."""

    def get(self, request):
        rows = list(Favorite.objects.filter(
            user=request.user,
            product__is_active=True,
            product__category__is_active=True,
        ).select_related("product"))
        product_ids = [row.product_id for row in rows]
        cards = {}
        if product_ids:
            variants = build_variant_queryset({}).filter(product_id__in=product_ids).order_by(
                "product_id", "position", "id"
            )
            for variant in variants:
                if variant.product_id not in cards:
                    cards[variant.product_id] = VariantProductListSerializer(variant).data

        return Response([
            {
                "product_id": row.product_id,
                "product_slug": row.product.slug,
                "product_name": row.product.name,
                "created_at": row.created_at,
                "card": cards.get(row.product_id),
            }
            for row in rows
        ])

    def post(self, request):
        raw_id = request.data.get("product_id")
        try:
            if isinstance(raw_id, bool):
                raise ValueError
            product_id = int(raw_id)
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "validation_error", "message": "A valid product_id is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        product = get_object_or_404(
            Product.objects.filter(is_active=True, category__is_active=True),
            pk=product_id,
        )
        Favorite.objects.get_or_create(user=request.user, product=product)
        return Response(
            {"product_id": product.pk, "product_slug": product.slug, "product_name": product.name},
            status=status.HTTP_201_CREATED,
        )


@method_decorator(never_cache, name="dispatch")
class FavoriteDetailView(APIView):
    def delete(self, request, slug: str):
        favorite = get_object_or_404(
            Favorite.objects.select_related("product"),
            user=request.user,
            product__slug=slug,
        )
        favorite.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)



class VariantProductListView(ListAPIView):
    """Public catalog listing with one result per active color variant."""
    serializer_class = VariantProductListSerializer
    pagination_class = CatalogPagination
    authentication_classes: list = []
    permission_classes: list = []

    def get_queryset(self):
        params = CatalogQuerySerializer(data=self.request.query_params, partial=True)
        params.is_valid(raise_exception=True)
        return build_variant_queryset(params.validated_data)
