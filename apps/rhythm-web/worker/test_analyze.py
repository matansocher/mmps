import json
import unittest
import wave
from pathlib import Path
from uuid import uuid4

import numpy as np

import analyze
import demo


class ChartTests(unittest.TestCase):
    def test_transposed_riff_repeats_only_with_matching_rhythm(self):
        times = np.arange(12) * .25
        times[-1] += .15
        pitches = np.array([50, 54, 52, 57, 55, 59, 57, 62, 60, 64, 62, 67])
        contour = np.linspace(0, 1, 12)
        lanes = analyze.match_riffs(times, pitches, np.ones(12, dtype=bool), contour)
        np.testing.assert_equal(lanes[:4], lanes[4:8])
        np.testing.assert_equal(lanes[8:], contour[8:])

    def setUp(self):
        self.path = Path(__file__).with_name(f"{uuid4()}.wav")
        self.addCleanup(self.path.unlink, missing_ok=True)

    def test_demo_charts_are_distinct_and_playable(self):
        demo.render(self.path)
        duration, data = analyze.features(self.path)
        self.assertTrue(45 <= duration <= 65)
        result = analyze.charts(duration, data)
        json.dumps(result, allow_nan=False)
        self.assertAlmostEqual(result["bpm"], 124, delta=1)
        self.assertFalse(result["pianoLike"])
        previous_count = 0
        for name, width, gap in (("Easy", 3, .55), ("Medium", 4, .28), ("Hard", 5, .19), ("Expert", 5, .115)):
            chart = result["charts"][name]
            self.assertGreater(len(chart), previous_count)
            previous_count = len(chart)
            previous = -1
            end = -1
            for note in chart:
                self.assertGreaterEqual(note["time"] - previous, gap - .001)
                self.assertGreater(note["time"], end)
                self.assertGreaterEqual(note["duration"], 0)
                previous = note["time"]
                end = previous + note["duration"]
                self.assertLessEqual(end, duration - .4 + 1e-6)
                lanes = note["lanes"]
                self.assertTrue(1 <= len(lanes) <= (1 if name == "Easy" else 2))
                self.assertEqual(lanes, sorted(set(lanes)))
                self.assertTrue(all(0 <= lane < width for lane in lanes))
        self.assertTrue(any(len(note["lanes"]) == 2 for note in result["charts"]["Expert"]))
        previous_count = 0
        for name, width in (("Easy", 3), ("Medium", 4), ("Hard", 5), ("Expert", 5)):
            hits = result["drums"][name]
            self.assertGreater(len(hits), previous_count)
            previous_count = len(hits)
            self.assertNotEqual(hits, result["charts"][name])
            self.assertTrue(all(hit["duration"] == 0 for hit in hits))
            self.assertEqual({lane for hit in hits for lane in hit["lanes"]}, set(range(width)))
        self.assertTrue(all(len(hit["lanes"]) == 1 for hit in result["drums"]["Easy"]))
        self.assertTrue(any(len(hit["lanes"]) == 2 for hit in result["drums"]["Expert"]))

    def test_drums_map_independent_attacks_to_kit_pieces(self):
        events = np.arange(5) * 55
        bands = np.zeros((5, 300))
        bands[np.arange(5), events] = 1
        hits = analyze.drum_charts(events, np.ones(5), np.ones(5), bands, 4)
        self.assertEqual([note["lanes"] for note in hits["Expert"]], [[0], [1], [2], [3], [4]])

    def test_repeated_synth_riff_tracks_pitch_beats_and_rest_across_blocks(self):
        track = np.zeros(44100 * 18)
        t = np.arange(round(44100 * .39)) / 44100
        for i in range(28):
            start = round((.25 + i * .5) * 44100)
            freq = [330, 440, 550, 660][i % 4]
            track[start:start + len(t)] = np.sin(2 * np.pi * freq * t) * np.exp(-2 * t)
        with wave.open(str(self.path), "wb") as out:
            out.setparams((2, 2, 44100, 0, "NONE", "not compressed"))
            out.writeframes(np.repeat((track * 28000).astype("<i2"), 2).tobytes())
        result = analyze.charts(*analyze.features(self.path))
        self.assertAlmostEqual(result["bpm"], 120, delta=1)
        chart = result["charts"]["Medium"]
        for i in range(28):
            self.assertAlmostEqual(result["beats"][i], .25 + i * .5, delta=.035)
            self.assertAlmostEqual(chart[i]["time"], .25 + i * .5, delta=.035)
            self.assertIn(i % 4, chart[i]["lanes"])
        self.assertTrue(any(note["duration"] > .35 for note in chart))
        self.assertLess(chart[-1]["time"], 14.3)

    def test_piano_attack_pitch_chords_and_decay(self):
        track = np.zeros(44100 * 14)
        t = np.arange(round(44100 * .68)) / 44100
        melody = [60, 62, 64, 67, 69, 72]
        for i in range(18):
            start = round((.25 + i * .75) * 44100)
            for key in [melody[i % 6]] + ([64] if i % 6 == 5 else []):
                phase = 2 * np.pi * 440 * 2 ** ((key - 69) / 12) * t
                track[start:start + len(t)] += (np.sin(phase) + .4 * np.sin(2 * phase)) * np.exp(-2.5 * t)
        with wave.open(str(self.path), "wb") as out:
            out.setparams((2, 2, 44100, 0, "NONE", "not compressed"))
            out.writeframes(np.repeat((track * 10000).astype("<i2"), 2).tobytes())
        result = analyze.charts(*analyze.features(self.path))
        self.assertTrue(result["pianoLike"])
        for name, width in [("Easy", 3), ("Medium", 4), ("Hard", 5), ("Expert", 5)]:
            notes = result["piano"][name]
            self.assertEqual(len(notes), 18)
            self.assertTrue(all(.34 <= n["duration"] < .7 for n in notes))
            self.assertTrue(all(len(n["lanes"]) == len(n["midi"]) for n in notes))
            self.assertEqual(notes[0]["lanes"], [width - 1])
            for i, note in enumerate(notes):
                self.assertAlmostEqual(note["time"], .25 + i * .75, delta=.045)
                if i % 6 != 5:
                    self.assertEqual(note["midi"], [melody[i % 6]])
        self.assertTrue(all(len(n["lanes"]) == 1 for n in result["piano"]["Easy"]))
        self.assertEqual(result["piano"]["Expert"][5]["midi"], [72, 64])

    def test_silence_is_not_charted(self):
        with self.assertRaisesRegex(ValueError, "no audible signal"):
            analyze.charts(5, np.zeros((6, 430)))

    def test_unpitched_loop_keeps_its_attacks_without_identical_charts(self):
        t = (np.arange(44100 * 12) / 44100 - .2) % .5
        kick = np.sin(2 * np.pi * 110 * t) * np.exp(-90 * t)
        with wave.open(str(self.path), "wb") as out:
            out.setparams((2, 2, 44100, 0, "NONE", "not compressed"))
            out.writeframes(np.repeat((kick * 28000).astype("<i2"), 2).tobytes())
        result = analyze.charts(*analyze.features(self.path))
        patterns = set()
        for chart in result["charts"].values():
            patterns.add(tuple(tuple(note["lanes"]) for note in chart))
            for note in chart:
                beat = round((note["time"] - .2) / .5)
                self.assertAlmostEqual(note["time"], .2 + beat * .5, delta=.04)
        self.assertEqual(len(patterns), 4)


if __name__ == "__main__":
    unittest.main()
