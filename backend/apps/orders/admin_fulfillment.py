"""Staff-only fulfillment status actions for successfully paid orders."""
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import serializers, status

from .models import Order, OrderStatusHistory


class StaffOrderChangePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and user.is_active and user.is_staff
            and user.has_perm("orders.view_order")
            and user.has_perm("orders.change_order")
        )


class StatusChangeInput(serializers.Serializer):
    status = serializers.ChoiceField(choices=[
        Order.UNDER_REVIEW, Order.CONFIRMED, Order.SHIPPING, Order.SHIPPED,
    ])
    note = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")


TRANSITIONS = {
    Order.UNDER_REVIEW: Order.CONFIRMED,
    Order.CONFIRMED: Order.SHIPPING,
    Order.SHIPPING: Order.SHIPPED,
}


@method_decorator(never_cache, name="dispatch")
class AdminOrderStatusView(APIView):
    permission_classes = [StaffOrderChangePermission]

    def post(self, request, order_id):
        serializer = StatusChangeInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        requested = serializer.validated_data["status"]
        note = serializer.validated_data["note"].strip()

        with transaction.atomic():
            order = get_object_or_404(Order.objects.select_for_update(), pk=order_id)
            if order.payment_status != Order.PAID:
                return Response(
                    {"error": {"code": "order_not_paid", "message": "فقط سفارش پرداخت‌شده قابل مدیریت است."}},
                    status=status.HTTP_409_CONFLICT,
                )
            if order.status == requested:
                return Response({"status": order.status, "unchanged": True})
            if TRANSITIONS.get(order.status) != requested:
                return Response(
                    {"error": {"code": "invalid_status_transition", "message": "تغییر وضعیت باید به ترتیب مراحل ارسال انجام شود."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            previous = order.status
            order.status = requested
            order.save(update_fields=["status", "updated_at"])
            OrderStatusHistory.objects.create(
                order=order,
                previous_status=previous,
                new_status=requested,
                changed_by=request.user,
                note=note,
            )
        return Response({"status": requested, "previous_status": previous}, status=status.HTTP_200_OK)
