"""Atomic admin action to mark every size of a product out of stock.

The product and its variants remain published. Stock reaches zero only through the
audited inventory service, so every changed size gets an InventoryAdjustment row.
"""
from django.db import transaction
from django.shortcuts import get_object_or_404

from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Product, VariantSize
from apps.inventory.services import adjust_stock


class ProductMarkOutOfStockView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, product_id):
        user = request.user
        required_permissions = (
            "catalog.change_product",
            "catalog.view_variantsize",
            "inventory.add_inventoryadjustment",
        )
        if not user.is_staff or not user.is_active or not user.has_perms(required_permissions):
            raise PermissionDenied("مجوز ناموجود کردن محصول را ندارید.")

        with transaction.atomic():
            product = get_object_or_404(
                Product.objects.select_for_update(),
                pk=product_id,
            )
            # Lock all stock rows in a stable order before changing any of them.
            rows = list(
                VariantSize.objects.select_for_update(of=("self",))
                .filter(variant__product=product)
                .order_by("pk")
            )
            adjusted = 0
            for row in rows:
                if row.stock_quantity <= 0:
                    continue
                adjust_stock(
                    variant_size_id=row.pk,
                    quantity_change=-row.stock_quantity,
                    reason="ناموجود کردن محصول از پنل مدیریت",
                    created_by=user,
                )
                adjusted += 1

        return Response({
            "product_id": product.pk,
            "adjusted_sizes": adjusted,
            "stock_quantity": 0,
            "is_active": product.is_active,
        })
