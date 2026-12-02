from django.contrib import admin

from mental_health.models import Emotion


@admin.register(Emotion)
class EmotionAdmin(admin.ModelAdmin):
    """Global reference data: read-only through the API, managed here."""

    list_display = ("name", "key", "is_positive", "order")
    list_editable = ("is_positive", "order")
    list_filter = ("is_positive",)
    search_fields = ("name", "key")
    ordering = ("order", "name")
    readonly_fields = ("created_at", "updated_at")
