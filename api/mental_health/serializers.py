from django.db import transaction
from django.utils.translation import gettext as _
from rest_framework import serializers

from mental_health.models import (
    INTENSITY_MAX,
    INTENSITY_MIN,
    SCORE_MAX,
    SCORE_MIN,
    Emotion,
    MoodDay,
    MoodEntry,
    MoodEntryEmotion,
)

# The longest period a list of days or the statistics cover at once (a year, leap day included).
MAX_PERIOD_DAYS = 366


class EmotionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Emotion
        fields = ["id", "key", "name", "is_positive", "order"]


class EntryEmotionSerializer(serializers.ModelSerializer):
    """An emotion of an entry: written as `emotion_id` + `intensity`, read with the emotion's data."""

    # Emotions are global (no household), so a plain related field is right here.
    emotion_id = serializers.PrimaryKeyRelatedField(
        queryset=Emotion.objects.all(), source="emotion"
    )
    key = serializers.CharField(source="emotion.key", read_only=True)
    name = serializers.CharField(source="emotion.name", read_only=True)
    is_positive = serializers.BooleanField(source="emotion.is_positive", read_only=True)
    intensity = serializers.IntegerField(min_value=INTENSITY_MIN, max_value=INTENSITY_MAX)

    class Meta:
        model = MoodEntryEmotion
        fields = ["emotion_id", "key", "name", "is_positive", "intensity"]


class MoodEntrySerializer(serializers.ModelSerializer):
    # Always the requesting user: entries are private, nobody writes them for someone else.
    user = serializers.HiddenField(default=serializers.CurrentUserDefault())
    score = serializers.IntegerField(min_value=SCORE_MIN, max_value=SCORE_MAX)
    emotions = EntryEmotionSerializer(many=True, required=False)

    class Meta:
        model = MoodEntry
        fields = [
            "id",
            "user",
            "date",
            "time",
            "score",
            "emotions",
            "note",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_emotions(self, value):
        ids = [item["emotion"].id for item in value]
        if len(ids) != len(set(ids)):
            # DRF's own message (already translated): an emotion may appear once per entry.
            raise serializers.ValidationError(_("This field must be unique."))
        return value

    @transaction.atomic
    def create(self, validated_data):
        emotions = validated_data.pop("emotions", [])
        entry = super().create(validated_data)
        self._set_emotions(entry, emotions)
        return entry

    @transaction.atomic
    def update(self, instance, validated_data):
        emotions = validated_data.pop("emotions", None)
        entry = super().update(instance, validated_data)
        if emotions is not None:  # left out of a PATCH: the emotions stay as they are
            entry.emotions.all().delete()
            self._set_emotions(entry, emotions)
        return entry

    @staticmethod
    def _set_emotions(entry, emotions):
        MoodEntryEmotion.objects.bulk_create(
            MoodEntryEmotion(entry=entry, emotion=item["emotion"], intensity=item["intensity"])
            for item in emotions
        )


class MoodDayListSerializer(serializers.ModelSerializer):
    """A day as every household member sees it: whose it is, the date and the score, nothing more."""

    user_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = MoodDay
        fields = ["user_id", "date", "score"]


class OwnDaySerializer(serializers.Serializer):
    """The user's own day: its summary, the entries' average and the entries themselves."""

    date = serializers.DateField()
    score = serializers.DecimalField(max_digits=3, decimal_places=1, allow_null=True)
    is_manual = serializers.BooleanField()
    note = serializers.CharField(allow_blank=True)
    # What `score` goes back to when the user hands it to the entries (null without entries).
    average = serializers.DecimalField(max_digits=3, decimal_places=1, allow_null=True)
    entries = MoodEntrySerializer(many=True)


class DayUpdateSerializer(serializers.Serializer):
    # A number sets the day's score by hand; null makes it the average of the entries again.
    score = serializers.DecimalField(
        max_digits=3, decimal_places=1, min_value=SCORE_MIN, max_value=SCORE_MAX, allow_null=True
    )
    note = serializers.CharField(allow_blank=True, required=False)


class PeriodQuerySerializer(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()

    def validate(self, attrs):
        start, end = attrs["start_date"], attrs["end_date"]
        if start > end:
            raise serializers.ValidationError(
                {"end_date": _("End date must be on or after start date.")}
            )
        if (end - start).days >= MAX_PERIOD_DAYS:
            raise serializers.ValidationError(
                {"start_date": _("Range is limited to %(days)s days.") % {"days": MAX_PERIOD_DAYS}}
            )
        return attrs


class DayListQuerySerializer(PeriodQuerySerializer):
    user = serializers.IntegerField(required=False, help_text="Only this member's days")


class ScoreSummarySerializer(serializers.Serializer):
    days_count = serializers.IntegerField()
    average_score = serializers.DecimalField(max_digits=3, decimal_places=1, allow_null=True)


class WeekdaySummarySerializer(ScoreSummarySerializer):
    weekday = serializers.IntegerField(help_text="1 = Monday ... 7 = Sunday")


class EmotionStatsSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    key = serializers.CharField()
    name = serializers.CharField()
    is_positive = serializers.BooleanField()
    count = serializers.IntegerField()
    average_intensity = serializers.DecimalField(max_digits=2, decimal_places=1)


class StatsSerializer(ScoreSummarySerializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    entries_count = serializers.IntegerField()
    emotions = EmotionStatsSerializer(many=True)
    weekdays = WeekdaySummarySerializer(many=True)
    with_training = ScoreSummarySerializer()
    without_training = ScoreSummarySerializer()
