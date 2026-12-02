from datetime import date
from decimal import Decimal

from common.testing import HouseholdAPITestCase
from fitness.models import Training
from mental_health.models import Emotion, MoodDay, MoodEntry
from users.models import HouseholdInvitation
from users.services import accept_invitation

EMOTIONS_URL = "/api/mental-health/emotions/"
ENTRIES_URL = "/api/mental-health/entries/"
DAYS_URL = "/api/mental-health/days/"
STATS_URL = "/api/mental-health/stats/"
DAY = "2026-11-30"  # a Monday


class MentalHealthTestCase(HouseholdAPITestCase):
    def setUp(self):
        super().setUp()
        self.joy = Emotion.objects.get(key="joy")
        self.stress = Emotion.objects.get(key="stress")

    def add_entry(self, score, day=DAY, time="10:00", emotions=()):
        response = self.client.post(
            ENTRIES_URL,
            {
                "date": day,
                "time": time,
                "score": score,
                "emotions": [{"emotion_id": e.id, "intensity": i} for e, i in emotions],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def own_day(self, day=DAY):
        response = self.client.get(f"{DAYS_URL}{day}/")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def set_day(self, score, day=DAY, **extra):
        response = self.client.put(f"{DAYS_URL}{day}/", {"score": score, **extra}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def join_alice(self, user):
        accept_invitation(
            HouseholdInvitation.objects.create(
                household=self.alice_household, invited_user=user, invited_by=self.alice
            )
        )


class EmotionTests(MentalHealthTestCase):
    def test_emotions_are_seeded_in_order(self):
        # mental_health/migrations/0002_seed_emotions.py
        response = self.client.get(EMOTIONS_URL)
        self.assertEqual(response.status_code, 200)
        keys = [e["key"] for e in response.data]
        self.assertEqual(keys[:3], ["joy", "calm", "gratitude"])
        self.assertIn("stress", keys)
        self.assertEqual(len(keys), 21)

    def test_emotions_are_read_only(self):
        response = self.client.post(EMOTIONS_URL, {"key": "x", "name": "X"}, format="json")
        self.assertEqual(response.status_code, 405)


class EntryTests(MentalHealthTestCase):
    def test_create_entry_with_emotions(self):
        data = self.add_entry(7, emotions=[(self.joy, 4), (self.stress, 2)])
        entry = MoodEntry.objects.get(id=data["id"])
        self.assertEqual(entry.household, self.alice_household)
        self.assertEqual(entry.user, self.alice)
        self.assertEqual(
            [(e["key"], e["intensity"]) for e in data["emotions"]], [("joy", 4), ("stress", 2)]
        )

    def test_score_and_intensity_ranges(self):
        payload = {"date": DAY, "time": "10:00", "score": 11}
        self.assertEqual(self.client.post(ENTRIES_URL, payload, format="json").status_code, 400)
        payload = {
            "date": DAY,
            "time": "10:00",
            "score": 5,
            "emotions": [{"emotion_id": self.joy.id, "intensity": 6}],
        }
        self.assertEqual(self.client.post(ENTRIES_URL, payload, format="json").status_code, 400)

    def test_an_emotion_appears_once_per_entry(self):
        payload = {
            "date": DAY,
            "time": "10:00",
            "score": 5,
            "emotions": [
                {"emotion_id": self.joy.id, "intensity": 2},
                {"emotion_id": self.joy.id, "intensity": 3},
            ],
        }
        response = self.client.post(ENTRIES_URL, payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("emotions", response.data)

    def test_patch_without_emotions_keeps_them(self):
        data = self.add_entry(7, emotions=[(self.joy, 4)])
        response = self.client.patch(f"{ENTRIES_URL}{data['id']}/", {"score": 8}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([e["key"] for e in response.data["emotions"]], ["joy"])

        response = self.client.patch(
            f"{ENTRIES_URL}{data['id']}/",
            {"emotions": [{"emotion_id": self.stress.id, "intensity": 1}]},
            format="json",
        )
        self.assertEqual([e["key"] for e in response.data["emotions"]], ["stress"])

    def test_entries_are_private_even_within_the_household(self):
        data = self.add_entry(7)
        self.join_alice(self.bob)
        self.client.force_authenticate(self.bob)
        self.assertEqual(self.results(self.client.get(ENTRIES_URL)), [])
        self.assertEqual(self.client.get(f"{ENTRIES_URL}{data['id']}/").status_code, 404)
        self.assertEqual(
            self.client.patch(
                f"{ENTRIES_URL}{data['id']}/", {"score": 1}, format="json"
            ).status_code,
            404,
        )
        self.assertEqual(self.client.delete(f"{ENTRIES_URL}{data['id']}/").status_code, 404)
        self.assertEqual(self.own_day()["entries"], [])  # bob's own (empty) day, not alice's

    def test_other_households_entries_are_invisible(self):
        data = self.add_entry(7)
        self.client.force_authenticate(self.bob)
        self.assertEqual(self.results(self.client.get(ENTRIES_URL)), [])
        self.assertEqual(self.client.get(f"{ENTRIES_URL}{data['id']}/").status_code, 404)


class DayScoreTests(MentalHealthTestCase):
    def test_day_score_is_the_entries_average(self):
        self.add_entry(7)
        self.add_entry(8, time="18:00")
        day = self.own_day()
        self.assertEqual(Decimal(day["score"]), Decimal("7.5"))
        self.assertFalse(day["is_manual"])
        self.assertEqual([e["time"] for e in day["entries"]], ["10:00:00", "18:00:00"])

    def test_average_rounds_half_up(self):
        for score in (7, 7, 8, 8, 8, 8, 8, 8):  # 62 / 8 = 7.75
            self.add_entry(score)
        self.assertEqual(self.own_day()["score"], "7.8")

    def test_manual_score_until_the_next_entry(self):
        self.add_entry(4)
        day = self.set_day(9)
        self.assertEqual(Decimal(day["score"]), 9)
        self.assertTrue(day["is_manual"])
        self.assertEqual(Decimal(day["average"]), 4)

        self.add_entry(6, time="12:00")  # a new entry: back to the average
        day = self.own_day()
        self.assertEqual(Decimal(day["score"]), 5)
        self.assertFalse(day["is_manual"])

    def test_editing_or_deleting_an_entry_also_resets_a_manual_score(self):
        first = self.add_entry(4)
        self.add_entry(6, time="12:00")
        self.set_day(9)
        self.client.patch(f"{ENTRIES_URL}{first['id']}/", {"score": 8}, format="json")
        self.assertEqual(self.own_day()["score"], "7.0")

        self.set_day(2)
        self.client.delete(f"{ENTRIES_URL}{first['id']}/")
        day = self.own_day()
        self.assertEqual(day["score"], "6.0")
        self.assertFalse(day["is_manual"])

    def test_null_score_hands_the_day_back_to_the_average(self):
        self.add_entry(3)
        self.set_day(9)
        day = self.set_day(None)
        self.assertEqual(day["score"], "3.0")
        self.assertFalse(day["is_manual"])

    def test_a_day_rated_by_hand_without_entries(self):
        day = self.set_day(6, note="Miran dan")
        self.assertEqual(day["score"], "6.0")
        self.assertEqual(day["note"], "Miran dan")
        self.assertIsNone(day["average"])
        self.assertEqual(day["entries"], [])

    def test_deleting_the_last_entry_clears_an_automatic_day(self):
        data = self.add_entry(7)
        self.client.delete(f"{ENTRIES_URL}{data['id']}/")
        self.assertFalse(MoodDay.objects.exists())
        self.assertIsNone(self.own_day()["score"])

    def test_deleting_the_last_entry_keeps_the_note(self):
        data = self.add_entry(7)
        self.set_day(None, note="Beleška")
        self.client.delete(f"{ENTRIES_URL}{data['id']}/")
        day = self.own_day()
        self.assertIsNone(day["score"])
        self.assertEqual(day["note"], "Beleška")

    def test_moving_an_entry_to_another_day_refreshes_both(self):
        self.add_entry(4)
        moved = self.add_entry(8, time="12:00")
        self.client.patch(f"{ENTRIES_URL}{moved['id']}/", {"date": "2026-12-01"}, format="json")
        self.assertEqual(self.own_day()["score"], "4.0")
        self.assertEqual(self.own_day("2026-12-01")["score"], "8.0")

    def test_day_score_range_and_bad_dates(self):
        response = self.client.put(f"{DAYS_URL}{DAY}/", {"score": 10.5}, format="json")
        self.assertEqual(response.status_code, 400)
        response = self.client.get(f"{DAYS_URL}2026-02-30/")
        self.assertEqual(response.status_code, 400)
        self.assertIn("date", response.data)


class DayListTests(MentalHealthTestCase):
    def test_members_see_each_others_day_scores_only(self):
        self.join_alice(self.bob)
        self.add_entry(7, emotions=[(self.joy, 3)])
        self.set_day(None, note="Privatno")
        self.client.force_authenticate(self.bob)
        self.add_entry(4)

        response = self.client.get(DAYS_URL, {"start_date": "2026-11-01", "end_date": DAY})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            [(d["user_id"], d["score"]) for d in response.data],
            [(self.alice.id, "7.0"), (self.bob.id, "4.0")],
        )
        self.assertEqual(set(response.data[0]), {"user_id", "date", "score"})  # no note

        response = self.client.get(
            DAYS_URL, {"start_date": "2026-11-01", "end_date": DAY, "user": self.alice.id}
        )
        self.assertEqual([d["user_id"] for d in response.data], [self.alice.id])

    def test_other_households_days_are_invisible(self):
        self.add_entry(7)
        self.client.force_authenticate(self.bob)
        response = self.client.get(DAYS_URL, {"start_date": "2026-11-01", "end_date": DAY})
        self.assertEqual(response.data, [])

    def test_note_only_days_are_not_listed(self):
        self.set_day(None, note="Samo beleška")
        response = self.client.get(DAYS_URL, {"start_date": "2026-11-01", "end_date": DAY})
        self.assertEqual(response.data, [])

    def test_period_is_required_and_limited(self):
        self.assertEqual(self.client.get(DAYS_URL).status_code, 400)
        response = self.client.get(DAYS_URL, {"start_date": DAY, "end_date": "2026-11-01"})
        self.assertIn("end_date", response.data)
        response = self.client.get(DAYS_URL, {"start_date": "2025-01-01", "end_date": DAY})
        self.assertIn("start_date", response.data)


class StatsTests(MentalHealthTestCase):
    def test_stats(self):
        # Monday: 8 (with a training), Tuesday: 4, next Monday: rated 6 by hand
        self.add_entry(8, emotions=[(self.joy, 4), (self.stress, 2)])
        self.add_entry(4, day="2026-12-01", emotions=[(self.stress, 4)])
        self.set_day(6, day="2026-12-07")
        Training.objects.create(
            household=self.alice_household, user=self.alice, date=date(2026, 11, 30)
        )

        response = self.client.get(STATS_URL, {"start_date": DAY, "end_date": "2026-12-07"})
        self.assertEqual(response.status_code, 200, response.data)
        data = response.data
        self.assertEqual(data["days_count"], 3)
        self.assertEqual(data["average_score"], "6.0")
        self.assertEqual(data["entries_count"], 2)
        self.assertEqual(
            [(e["key"], e["count"], e["average_intensity"]) for e in data["emotions"]],
            [("stress", 2, "3.0"), ("joy", 1, "4.0")],
        )
        weekdays = {w["weekday"]: w for w in data["weekdays"]}
        self.assertEqual(len(weekdays), 7)
        self.assertEqual((weekdays[1]["days_count"], weekdays[1]["average_score"]), (2, "7.0"))
        self.assertIsNone(weekdays[3]["average_score"])
        self.assertEqual(data["with_training"], {"days_count": 1, "average_score": "8.0"})
        self.assertEqual(data["without_training"], {"days_count": 2, "average_score": "5.0"})

    def test_stats_are_only_the_users_own(self):
        self.join_alice(self.bob)
        self.add_entry(8, emotions=[(self.joy, 4)])
        self.client.force_authenticate(self.bob)
        response = self.client.get(STATS_URL, {"start_date": DAY, "end_date": DAY})
        self.assertEqual(response.data["days_count"], 0)
        self.assertIsNone(response.data["average_score"])
        self.assertEqual(response.data["emotions"], [])

    def test_stats_period_is_validated(self):
        response = self.client.get(STATS_URL, {"start_date": DAY, "end_date": "2026-11-01"})
        self.assertEqual(response.status_code, 400)
