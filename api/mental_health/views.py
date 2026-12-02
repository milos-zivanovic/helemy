import django_filters
from django.db import transaction
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, serializers, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.mixins import HouseholdMixin, HouseholdModelViewSet, get_request_household
from common.permissions import IsHouseholdMember
from mental_health import services
from mental_health.models import Emotion, MoodDay, MoodEntry
from mental_health.serializers import (
    DayListQuerySerializer,
    DayUpdateSerializer,
    EmotionSerializer,
    MoodDayListSerializer,
    MoodEntrySerializer,
    OwnDaySerializer,
    PeriodQuerySerializer,
    StatsSerializer,
)

# Privacy: entries, notes and statistics are only ever the requesting user's own. The one thing
# household members share is the day score (`days/`).


@extend_schema_view(
    list=extend_schema(tags=["Mental health - Emotions"]),
    retrieve=extend_schema(tags=["Mental health - Emotions"]),
)
class EmotionViewSet(viewsets.ReadOnlyModelViewSet):
    """Global, read-only reference data (no household), managed through the admin."""

    queryset = Emotion.objects.all()
    serializer_class = EmotionSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None  # a short, fixed list


class MoodEntryFilter(django_filters.FilterSet):
    date = django_filters.DateFilter(field_name="date", label="Exact date")
    start_date = django_filters.DateFilter(
        field_name="date", lookup_expr="gte", label="Date on or after"
    )
    end_date = django_filters.DateFilter(
        field_name="date", lookup_expr="lte", label="Date on or before"
    )

    class Meta:
        model = MoodEntry
        fields = ["date", "start_date", "end_date"]


@extend_schema_view(
    list=extend_schema(tags=["Mental health - Entries"]),
    create=extend_schema(tags=["Mental health - Entries"]),
    retrieve=extend_schema(tags=["Mental health - Entries"]),
    update=extend_schema(tags=["Mental health - Entries"]),
    partial_update=extend_schema(tags=["Mental health - Entries"]),
    destroy=extend_schema(tags=["Mental health - Entries"]),
)
class MoodEntryViewSet(HouseholdModelViewSet):
    """
    The user's own entries (another member's are a 404). Every change recalculates the day's
    score (mental_health.services.refresh_day), also one the user had set by hand.
    """

    queryset = MoodEntry.objects.prefetch_related("emotions__emotion")
    serializer_class = MoodEntrySerializer
    filterset_class = MoodEntryFilter
    ordering = ["-date", "-time", "-id"]
    ordering_fields = ["date", "time"]
    search_fields = ["note"]

    def get_queryset(self):
        return super().get_queryset().filter(user=self.request.user)

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        entry = serializer.instance
        services.refresh_day(entry.household, entry.user, entry.date)

    @transaction.atomic
    def perform_update(self, serializer):
        old_date = serializer.instance.date
        super().perform_update(serializer)
        entry = serializer.instance
        services.refresh_day(entry.household, entry.user, entry.date)
        if old_date != entry.date:  # moved to another day: the old one loses an entry
            services.refresh_day(entry.household, entry.user, old_date)

    @transaction.atomic
    def perform_destroy(self, instance):
        household, user, date = instance.household, instance.user, instance.date
        instance.delete()
        services.refresh_day(household, user, date)


@extend_schema_view(
    list=extend_schema(tags=["Mental health - Days"], parameters=[DayListQuerySerializer]),
    retrieve=extend_schema(
        tags=["Mental health - Days"],
        parameters=[OpenApiParameter("date", OpenApiTypes.DATE, OpenApiParameter.PATH)],
        responses=OwnDaySerializer,
    ),
    update=extend_schema(
        tags=["Mental health - Days"],
        parameters=[OpenApiParameter("date", OpenApiTypes.DATE, OpenApiParameter.PATH)],
        request=DayUpdateSerializer,
        responses=OwnDaySerializer,
    ),
)
class MoodDayViewSet(HouseholdMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    """
    `days/?start_date=&end_date=` lists the day scores of every household member in the period
    (`user` for one member): the part of the mood they share. `days/{date}/` is the user's own
    day with its note and entries; PUT sets its score by hand (or back to the average with null).
    """

    queryset = MoodDay.objects.filter(score__isnull=False)
    serializer_class = MoodDayListSerializer
    permission_classes = [IsAuthenticated, IsHouseholdMember]
    pagination_class = None  # bounded by the period (at most a year per member)
    filter_backends = []
    lookup_field = "date"
    lookup_value_regex = r"\d{4}-\d{2}-\d{2}"
    http_method_names = ["get", "put", "head", "options"]

    def list(self, request, *args, **kwargs):
        params = DayListQuerySerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        data = params.validated_data
        days = self.get_queryset().filter(date__gte=data["start_date"], date__lte=data["end_date"])
        if "user" in data:
            days = days.filter(user_id=data["user"])
        return Response(self.get_serializer(days.order_by("date", "user_id"), many=True).data)

    def _date(self):
        # The URL already looks like a date; this catches ones like 2026-02-30.
        try:
            return serializers.DateField().run_validation(self.kwargs["date"])
        except ValidationError as exc:
            raise ValidationError({"date": exc.detail}) from exc

    def _own_day(self, date):
        household, user = self.get_household(), self.request.user
        day = MoodDay.objects.filter(household=household, user=user, date=date).first()
        entries = (
            MoodEntry.objects.filter(household=household, user=user, date=date)
            .prefetch_related("emotions__emotion")
            .order_by("time", "id")
        )
        data = {
            "date": date,
            "score": day.score if day else None,
            "is_manual": day.is_manual if day else False,
            "note": day.note if day else "",
            "average": services.entries_average(household, user, date),
            "entries": entries,
        }
        return Response(OwnDaySerializer(data, context=self.get_serializer_context()).data)

    def retrieve(self, request, *args, **kwargs):
        return self._own_day(self._date())

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        date = self._date()
        serializer = DayUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        services.set_day(
            self.get_household(),
            request.user,
            date,
            score=serializer.validated_data["score"],
            note=serializer.validated_data.get("note"),
        )
        return self._own_day(date)


class StatsView(APIView):
    """The user's own mood statistics for a period (at most a year); see services.stats."""

    permission_classes = [IsAuthenticated, IsHouseholdMember]

    @extend_schema(
        tags=["Mental health - Stats"],
        parameters=[PeriodQuerySerializer],
        responses=StatsSerializer,
    )
    def get(self, request):
        params = PeriodQuerySerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        data = services.stats(
            get_request_household(request),
            request.user,
            params.validated_data["start_date"],
            params.validated_data["end_date"],
        )
        return Response(StatsSerializer(data).data)
