from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Avg, Count

from fitness.models import Training
from mental_health.models import MoodDay, MoodEntry, MoodEntryEmotion

ONE_DECIMAL = Decimal("0.1")


def one_decimal(value):
    """7.25 -> 7.3 (half up, the way people round), None stays None."""
    if value is None:
        return None
    return Decimal(str(value)).quantize(ONE_DECIMAL, rounding=ROUND_HALF_UP)


def entries_average(household, user, date):
    """The average score of the user's entries on `date`, one decimal; None without entries."""
    average = MoodEntry.objects.filter(household=household, user=user, date=date).aggregate(
        average=Avg("score")
    )["average"]
    return one_decimal(average)


def refresh_day(household, user, date):
    """
    Called after every change to the entries of a day (new, edited, deleted): the day's score
    becomes their average again, also when the user had set it by hand. Without entries a manual
    score stays (a day rated by hand), an automatic one is cleared, and a day left with nothing
    (no score, no note) is removed.
    """
    average = entries_average(household, user, date)
    day = MoodDay.objects.filter(household=household, user=user, date=date).first()
    if average is not None:
        if day is None:
            MoodDay.objects.create(household=household, user=user, date=date, score=average)
        else:
            day.score, day.is_manual = average, False
            day.save(update_fields=["score", "is_manual", "updated_at"])
    elif day is not None and not day.is_manual:
        if day.note:
            day.score = None
            day.save(update_fields=["score", "updated_at"])
        else:
            day.delete()


def set_day(household, user, date, *, score, note=None):
    """
    The user's own summary of a day. A `score` makes it manual; None hands it back to the
    entries' average. `note` None leaves the note as it is. Returns the day, or None when nothing
    is left to keep (no score and no note).
    """
    day = MoodDay.objects.filter(household=household, user=user, date=date).first() or MoodDay(
        household=household, user=user, date=date
    )
    if score is None:
        day.score, day.is_manual = entries_average(household, user, date), False
    else:
        day.score, day.is_manual = one_decimal(score), True
    if note is not None:
        day.note = note
    if day.score is None and not day.note:
        if day.pk:
            day.delete()
        return None
    day.save()
    return day


def stats(household, user, start, end):
    """
    The user's own mood in a period (both ends inclusive): the average day score, the emotions by
    how often they came up, the average per weekday and on days with and without a training.
    """
    days = list(
        MoodDay.objects.filter(
            household=household,
            user=user,
            date__gte=start,
            date__lte=end,
            score__isnull=False,
        ).values_list("date", "score")
    )
    entries = MoodEntry.objects.filter(
        household=household, user=user, date__gte=start, date__lte=end
    )

    def summary(scores):
        return {
            "days_count": len(scores),
            "average_score": one_decimal(sum(scores) / len(scores)) if scores else None,
        }

    by_weekday = defaultdict(list)
    for date, score in days:
        by_weekday[date.isoweekday()].append(score)

    training_dates = set(
        Training.objects.filter(
            household=household, user=user, date__gte=start, date__lte=end
        ).values_list("date", flat=True)
    )

    emotions = (
        MoodEntryEmotion.objects.filter(entry__in=entries)
        .values("emotion_id", "emotion__key", "emotion__name", "emotion__is_positive")
        .annotate(count=Count("id"), average_intensity=Avg("intensity"))
        .order_by("-count", "emotion__order", "emotion__name")
    )

    return {
        "start_date": start,
        "end_date": end,
        **summary([score for _, score in days]),
        "entries_count": entries.count(),
        "emotions": [
            {
                "id": row["emotion_id"],
                "key": row["emotion__key"],
                "name": row["emotion__name"],
                "is_positive": row["emotion__is_positive"],
                "count": row["count"],
                "average_intensity": one_decimal(row["average_intensity"]),
            }
            for row in emotions
        ],
        # Monday (1) to Sunday (7), every weekday present (null average without rated days)
        "weekdays": [{"weekday": day, **summary(by_weekday[day])} for day in range(1, 8)],
        "with_training": summary([score for date, score in days if date in training_dates]),
        "without_training": summary([score for date, score in days if date not in training_dates]),
    }
