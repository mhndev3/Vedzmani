"""Paid-order fulfillment queue for the custom admin workspace.

Only audited fulfillment-stage transitions are writable through the dedicated action endpoint.
Payment state, refunds, cancellation and stock restoration remain separate workflows.
Customer PII is independently permission-gated.
"""
from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import serializers

from .models import Order, OrderItem, OrderStatusHistory
from .permissions import has_order_pii_permission, mask_phone


class StaffOrderViewPermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and user.is_active and user.is_staff
            and user.has_perm("orders.view_order")
        )


class AdminOrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = (
            "id", "variant_size_id", "product_name", "color_name", "size_label",
            "sku", "unit_price", "quantity", "subtotal",
        )


class AdminOrderStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_label = serializers.SerializerMethodField()

    class Meta:
        model = OrderStatusHistory
        fields = ("previous_status", "new_status", "changed_by_label", "note", "created_at")

    def get_changed_by_label(self, obj):
        return obj.changed_by.get_username() if obj.changed_by_id else "مدیر حذف‌شده"


class AdminOrderSerializer(serializers.ModelSerializer):
    items = AdminOrderItemSerializer(many=True, read_only=True)
    status_history = AdminOrderStatusHistorySerializer(many=True, read_only=True)
    customer_phone = serializers.SerializerMethodField()
    pii_hidden = serializers.SerializerMethodField()
    recipient_name = serializers.SerializerMethodField()
    recipient_first_name = serializers.SerializerMethodField()
    recipient_last_name = serializers.SerializerMethodField()
    national_code = serializers.SerializerMethodField()
    province = serializers.SerializerMethodField()
    city = serializers.SerializerMethodField()
    address = serializers.SerializerMethodField()
    postal_code = serializers.SerializerMethodField()
    customer_account_id = serializers.IntegerField(source="user_id", read_only=True)

    class Meta:
        model = Order
        fields = (
            "id", "status", "payment_status", "customer_phone", "customer_account_id",
            "recipient_name", "recipient_first_name", "recipient_last_name", "national_code",
            "province", "city", "address", "postal_code", "pii_hidden",
            "shipping_provider", "shipping_payment", "total", "paid_at", "created_at", "updated_at",
            "items", "status_history",
        )

    def _can_view_pii(self, obj):
        request = self.context["request"]
        return has_order_pii_permission(request.user)

    def get_customer_phone(self, obj):
        return obj.customer_phone if self._can_view_pii(obj) else mask_phone(obj.customer_phone)

    def get_pii_hidden(self, obj):
        return not self._can_view_pii(obj)

    def _pii(self, obj, field):
        return getattr(obj, field) if self._can_view_pii(obj) else ""

    def get_recipient_name(self, obj):
        return self._pii(obj, "recipient_name")

    def get_recipient_first_name(self, obj):
        return self._pii(obj, "recipient_first_name")

    def get_recipient_last_name(self, obj):
        return self._pii(obj, "recipient_last_name")

    def get_national_code(self, obj):
        return self._pii(obj, "national_code")

    def get_province(self, obj):
        return self._pii(obj, "province")

    def get_city(self, obj):
        return self._pii(obj, "city")

    def get_address(self, obj):
        return self._pii(obj, "address")

    def get_postal_code(self, obj):
        return self._pii(obj, "postal_code")


class AdminOrderPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


@method_decorator(never_cache, name="dispatch")
class AdminOrderListView(APIView):
    permission_classes = [StaffOrderViewPermission]
    pagination_class = AdminOrderPagination

    def get(self, request):
        # This workspace is a fulfillment queue, not a payment troubleshooting screen.
        # Unpaid/failed orders must never appear as eligible fulfillment work.
        queryset = Order.objects.filter(payment_status=Order.PAID).select_related("user").prefetch_related(
            Prefetch("items", queryset=OrderItem.objects.order_by("id")),
            Prefetch("status_history", queryset=OrderStatusHistory.objects.select_related("changed_by")),
        ).order_by("-created_at", "-id")

        status_filter = request.query_params.get("status")
        if status_filter:
            valid = {value for value, _ in Order.STATUS_CHOICES}
            if status_filter not in valid:
                return Response({"error": {"code": "invalid_status"}}, status=400)
            queryset = queryset.filter(status=status_filter)

        term = (request.query_params.get("search") or "").strip()
        if term:
            condition = Q(items__sku__icontains=term) | Q(items__product_name__icontains=term)
            if term.isascii() and term.isdecimal() and len(term) <= 18:
                condition |= Q(pk=int(term))
            queryset = queryset.filter(condition).distinct()

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = AdminOrderSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


@method_decorator(never_cache, name="dispatch")
class AdminOrderDetailView(APIView):
    permission_classes = [StaffOrderViewPermission]

    def get(self, request, order_id):
        order = get_object_or_404(
            Order.objects.filter(payment_status=Order.PAID).select_related("user").prefetch_related(
                Prefetch("items", queryset=OrderItem.objects.order_by("id")),
                Prefetch("status_history", queryset=OrderStatusHistory.objects.select_related("changed_by")),
            ),
            pk=order_id,
        )
        return Response(AdminOrderSerializer(order, context={"request": request}).data)
