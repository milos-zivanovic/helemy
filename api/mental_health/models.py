from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils.translation import gettext_lazy as _

# A mood is rated 1 (very bad) to 10 (great); an emotion's intensity 1 (barely) to 5 (very strong).
SCORE_MIN, SCORE_MAX = 1, 10
INTENSITY_MIN, INTENSITY_MAX = 1, 5

# Field labels: the ones already translated elsewhere ("date", "notes", ...) go through gettext; the
# new ones ("score", "intensity", ...) are plain until they get a Serbian entry in django.po. Labels
# show only in the admin and the schema, never in an API error a user reads.


class Emotion(models.Model):
    """
    Global reference data (no household), like fitness.MuscleGroup: read-only through the API,
    seeded by migration 0002 and edited in the admin. Clients translate an emotion by its `key`
    and fall back to `name` (Serbian) for one added in the admin.
    """

    key = models.SlugField(max_length=30, unique=True)
    name = models.CharField(_("name"), max_length=50)
    is_positive = models.BooleanField(default=True)
    order = models.PositiveIntegerField(_("order"), default=0)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self):
        return self.name


class MoodEntry(models.Model):
    """How the user felt at one moment of a day: a score and any number of emotions."""

    household = models.ForeignKey(
        "users.Household", on_delete=models.CASCADE, related_name="mood_entries"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="mood_entries"
    )
    date = models.DateField(_("date"))
    time = models.TimeField()
    score = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(SCORE_MIN), MaxValueValidator(SCORE_MAX)]
    )
    note = models.TextField(_("notes"), blank=True)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        ordering = ["-date", "-time", "-id"]
        indexes = [models.Index(fields=["household", "user", "date"])]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(score__gte=SCORE_MIN, score__lte=SCORE_MAX),
                name="mood_entry_score_range",
            ),
        ]

    def __str__(self):
        return f"{self.user} {self.date} {self.time:%H:%M}: {self.score}"


class MoodEntryEmotion(models.Model):
    """One emotion of an entry, with how strong it was."""

    entry = models.ForeignKey(MoodEntry, on_delete=models.CASCADE, related_name="emotions")
    emotion = models.ForeignKey(Emotion, on_delete=models.PROTECT, related_name="entry_emotions")
    intensity = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(INTENSITY_MIN), MaxValueValidator(INTENSITY_MAX)]
    )

    class Meta:
        ordering = ["emotion__order", "emotion__name"]
        constraints = [
            models.UniqueConstraint(fields=["entry", "emotion"], name="unique_emotion_per_entry"),
            models.CheckConstraint(
                condition=models.Q(intensity__gte=INTENSITY_MIN, intensity__lte=INTENSITY_MAX),
                name="mood_entry_emotion_intensity_range",
            ),
        ]

    def __str__(self):
        return f"{self.emotion} ({self.intensity})"


class MoodDay(models.Model):
    """
    The summary of a user's day. Its score is the average of the day's entries
    (mental_health.services.refresh_day) until the user sets one by hand (`is_manual`); the next
    change to the day's entries makes it the average again. A day can also be rated by hand
    without entries. Household members see each other's day scores, nothing else.
    """

    household = models.ForeignKey(
        "users.Household", on_delete=models.CASCADE, related_name="mood_days"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="mood_days"
    )
    date = models.DateField(_("date"))
    # One decimal: an average of 7 and 8 is 7.5. Null only while the day has just a note.
    score = models.DecimalField(
        max_digits=3,
        decimal_places=1,
        null=True,
        blank=True,
        validators=[MinValueValidator(SCORE_MIN), MaxValueValidator(SCORE_MAX)],
    )
    is_manual = models.BooleanField(default=False)
    note = models.TextField(_("notes"), blank=True)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        ordering = ["-date"]
        constraints = [
            models.UniqueConstraint(
                fields=["household", "user", "date"], name="unique_mood_day_per_user"
            ),
            models.CheckConstraint(
                condition=models.Q(score__isnull=True)
                | models.Q(score__gte=SCORE_MIN, score__lte=SCORE_MAX),
                name="mood_day_score_range",
            ),
        ]

    def __str__(self):
        return f"{self.user} {self.date}: {self.score}"
