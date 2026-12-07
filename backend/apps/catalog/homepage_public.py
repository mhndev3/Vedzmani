"""Public read-only homepage sections. Only published configuration and active catalog data leave the API."""
from django.db.models import Prefetch
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .filters import active_card_colors_queryset, build_product_queryset
from .models import HomepageSection
from .serializers import ProductListSerializer
from .storage import public_image_url


def _homepage_product_queryset(params=None):
    """Use the same one-row-per-product card contract as every other storefront shelf."""
    return build_product_queryset(params or {}).prefetch_related(
        Prefetch("color_variants", queryset=active_card_colors_queryset(), to_attr="active_colors")
    )


class HomepageSectionsPublicView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        sections = HomepageSection.objects.filter(status=HomepageSection.STATUS_PUBLISHED).prefetch_related(
            "categories", "products"
        )
        result = []
        for section in sections:
            row = {
                "id": section.pk,
                "position": section.position,
                "title": section.title,
                "section_label": section.section_label,
                "eyebrow": section.eyebrow,
                "section_type": section.section_type,
                "show_view_all": section.show_view_all,
                "view_all_url": section.view_all_url,
                "categories": [],
                "category_ids": list(section.categories.filter(is_active=True).order_by("position", "id").values_list("id", flat=True)),
                "products": [],
                "product_ids": list(section.products.filter(is_active=True, category__is_active=True).order_by("id").values_list("id", flat=True)),
            }
            if section.section_type == HomepageSection.TYPE_CATEGORIES:
                categories = section.categories.filter(is_active=True).order_by("position", "id")[:section.item_limit]
                for category in categories:
                    products = _homepage_product_queryset({"category": [category.slug]})[:1]
                    product_data = ProductListSerializer(products, many=True, context={"request": request}).data
                    category_image = None
                    if category.image:
                        category_image = {
                            "url": public_image_url(category.image.name),
                            "thumbnail_url": public_image_url(category.image.name),
                            "alt_text": category.name,
                        }
                    row["categories"].append({
                        "id": category.pk,
                        "name": category.name,
                        "slug": category.slug,
                        "image": category_image or (product_data[0]["image"] if product_data else None),
                    })
            elif section.section_type == HomepageSection.TYPE_PRODUCTS:
                product_ids = section.products.filter(is_active=True, category__is_active=True).values_list("id", flat=True)
                products = _homepage_product_queryset({}).filter(pk__in=product_ids)[:section.item_limit]
                row["products"] = ProductListSerializer(
                    products, many=True, context={"request": request}
                ).data
            else:
                pinned_ids = list(section.products.filter(
                    is_active=True, category__is_active=True
                ).order_by("id").values_list("id", flat=True))
                pinned_products = list(
                    _homepage_product_queryset({}).filter(pk__in=pinned_ids)[:section.item_limit]
                )
                remaining = section.item_limit - len(pinned_products)
                if remaining > 0:
                    newest_products = list(
                        _homepage_product_queryset({}).exclude(pk__in=pinned_ids)[:remaining]
                    )
                else:
                    newest_products = []
                row["products"] = ProductListSerializer(
                    pinned_products + newest_products, many=True, context={"request": request}
                ).data
            result.append(row)
        return Response({"sections": result})
