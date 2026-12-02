"""
Seed the global emotions. Emotion is read-only through the API, so without this a fresh database
has none to pick. Later changes go through the Django admin. The web client translates them by `key`.
"""

from django.db import migrations

# (key, Serbian name, is_positive), in the order they are offered
EMOTIONS = [
    ("joy", "Radost", True),
    ("calm", "Smirenost", True),
    ("gratitude", "Zahvalnost", True),
    ("contentment", "Zadovoljstvo", True),
    ("love", "Ljubav", True),
    ("excitement", "Uzbuđenje", True),
    ("pride", "Ponos", True),
    ("hope", "Nada", True),
    ("relief", "Olakšanje", True),
    ("energy", "Energičnost", True),
    ("stress", "Stres", False),
    ("anxiety", "Anksioznost", False),
    ("sadness", "Tuga", False),
    ("anger", "Ljutnja", False),
    ("frustration", "Frustracija", False),
    ("tiredness", "Umor", False),
    ("loneliness", "Usamljenost", False),
    ("fear", "Strah", False),
    ("guilt", "Krivica", False),
    ("disappointment", "Razočaranje", False),
    ("boredom", "Dosada", False),
]


def seed(apps, schema_editor):
    Emotion = apps.get_model("mental_health", "Emotion")
    for order, (key, name, is_positive) in enumerate(EMOTIONS, start=1):
        # get_or_create: keeps emotions that already exist (e.g. edited in the admin) untouched
        Emotion.objects.get_or_create(
            key=key, defaults={"name": name, "is_positive": is_positive, "order": order}
        )


class Migration(migrations.Migration):
    dependencies = [
        ("mental_health", "0001_initial"),
    ]

    # Reverse is a no-op: emotions may already be used by entries (PROTECT) or edited in the admin.
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
