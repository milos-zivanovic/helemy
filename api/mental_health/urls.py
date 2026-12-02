from django.urls import include, path
from rest_framework.routers import DefaultRouter

from mental_health.views import EmotionViewSet, MoodDayViewSet, MoodEntryViewSet, StatsView

router = DefaultRouter()
router.register(r"emotions", EmotionViewSet, basename="emotion")
router.register(r"entries", MoodEntryViewSet, basename="mood-entry")
router.register(r"days", MoodDayViewSet, basename="mood-day")

urlpatterns = [
    path("stats/", StatsView.as_view(), name="mood-stats"),
    path("", include(router.urls)),
]
