"""Staff-only sales aggregates sourced from server-verified paid order snapshots."""
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import Coalesce, TruncDate, TruncMonth, TruncWeek, TruncYear
from django.utils import timezone
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status

from .models import Order, OrderItem


class StaffFinancePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and user.is_active and user.is_staff
            and user.has_perm("orders.view_order")
        )


def _aware_start(day: date):
    return timezone.make_aware(datetime.combine(day, time.min), timezone.get_current_timezone())


def _month_start(day: date, months_back: int) -> date:
    month_index = day.year * 12 + day.month - 1 - months_back
    year, month_zero = divmod(month_index, 12)
    return date(year, month_zero + 1, 1)


def _money_total(start: date, end: date) -> Decimal:
    result = Order.objects.filter(payment_status=Order.PAID).annotate(
        revenue_date=Coalesce("paid_at", "created_at")
    ).filter(
        revenue_date__gte=_aware_start(start),
        revenue_date__lt=_aware_start(end + timedelta(days=1)),
    ).aggregate(value=Sum("total"))["value"]
    return result or Decimal("0")


def _series(truncator, start: date, now, label_format: str):
    rows = (
        Order.objects.filter(payment_status=Order.PAID)
        .annotate(revenue_date=Coalesce("paid_at", "created_at"))
        .filter(revenue_date__gte=_aware_start(start), revenue_date__lt=now)
        .annotate(bucket=truncator("revenue_date", tzinfo=timezone.get_current_timezone()))
        .values("bucket")
        .annotate(revenue=Sum("total"), orders=Count("id"))
        .order_by("bucket")
    )
    output = []
    for row in rows:
        bucket = row["bucket"]
        if isinstance(bucket, datetime):
            bucket = timezone.localtime(bucket).date() if timezone.is_aware(bucket) else bucket.date()
        output.append({
            "date": bucket.strftime(label_format),
            "revenue": str(row["revenue"] or 0),
            "orders": row["orders"],
        })
    return output


class AdminFinanceReportView(APIView):
    permission_classes = [StaffFinancePermission]

    def get(self, request):
        now = timezone.localtime(timezone.now())
        today = timezone.localdate()
        week_start = today - timedelta(days=today.weekday())
        month_start = today.replace(day=1)
        year_start = today.replace(month=1, day=1)

        start_raw = request.query_params.get("start_date")
        end_raw = request.query_params.get("end_date")
        if bool(start_raw) != bool(end_raw):
            return Response({"error": {"code": "date_range_required"}}, status=status.HTTP_400_BAD_REQUEST)
        if start_raw:
            try:
                compare_start = date.fromisoformat(start_raw)
                compare_end = date.fromisoformat(end_raw)
            except (TypeError, ValueError):
                return Response({"error": {"code": "invalid_date"}}, status=status.HTTP_400_BAD_REQUEST)
            if compare_end < compare_start or (compare_end - compare_start).days > 366:
                return Response({"error": {"code": "invalid_date_range"}}, status=status.HTTP_400_BAD_REQUEST)
        else:
            compare_end = today
            compare_start = today - timedelta(days=29)

        span = (compare_end - compare_start).days + 1
        previous_end = compare_start - timedelta(days=1)
        previous_start = previous_end - timedelta(days=span - 1)
        current_total = _money_total(compare_start, compare_end)
        previous_total = _money_total(previous_start, previous_end)
        difference = current_total - previous_total
        change_percent = (
            (difference * Decimal("100") / previous_total).quantize(Decimal("0.01"))
            if previous_total else None
        )

        best_start = month_start
        best_seller = (
            OrderItem.objects.filter(order__payment_status=Order.PAID)
            .annotate(revenue_date=Coalesce("order__paid_at", "order__created_at"))
            .filter(revenue_date__gte=_aware_start(best_start), revenue_date__lt=now)
            .values("product_name")
            .annotate(quantity=Sum("quantity"), revenue=Sum("subtotal"))
            .order_by("-quantity", "-revenue", "product_name")
            .first()
        )

        daily_start = today - timedelta(days=29)
        weekly_start = week_start - timedelta(weeks=11)
        monthly_start = _month_start(today, 11)
        yearly_start = today.replace(month=1, day=1).replace(year=today.year - 4)

        return Response({
            "timezone": timezone.get_current_timezone_name(),
            "currency": "Toman",
            "totals": {
                "today": str(_money_total(today, today)),
                "week": str(_money_total(week_start, today)),
                "month": str(_money_total(month_start, today)),
                "year": str(_money_total(year_start, today)),
            },
            "series": {
                "daily": _series(TruncDate, daily_start, now, "%Y-%m-%d"),
                "weekly": _series(TruncWeek, weekly_start, now, "%Y-%m-%d"),
                "monthly": _series(TruncMonth, monthly_start, now, "%Y-%m"),
                "yearly": _series(TruncYear, yearly_start, now, "%Y"),
            },
            "comparison": {
                "start_date": compare_start.isoformat(),
                "end_date": compare_end.isoformat(),
                "previous_start_date": previous_start.isoformat(),
                "previous_end_date": previous_end.isoformat(),
                "current_revenue": str(current_total),
                "previous_revenue": str(previous_total),
                "difference": str(difference),
                "change_percent": str(change_percent) if change_percent is not None else None,
            },
            "best_seller": {
                "product_name": best_seller["product_name"],
                "quantity": best_seller["quantity"],
                "revenue": str(best_seller["revenue"]),
                "period": "current_month",
            } if best_seller else None,
            "revenue_basis": "Verified paid order totals in Toman, grouped by paid_at; legacy paid orders use created_at as a historical approximation. Shipping is collect-on-delivery and excluded.",
        })
