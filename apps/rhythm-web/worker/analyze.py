"""Extract rhythm and melodic gestures from a stereo mix and chart them offline."""

import json
import sys
import wave

import numpy as np
from scipy import fft, ndimage, signal

RATE = 11025
HOP = 128
STEP = HOP / RATE
WINDOW = 1024
BLOCK = 1024  # frames; keep only one overlapping block of spectra in memory


def features(path):
    blocks = []
    window = signal.windows.hann(WINDOW).astype(np.float32)
    frequencies = fft.rfftfreq(WINDOW, 1 / RATE)
    with wave.open(str(path), "rb") as wav:
        if wav.getparams()[:3] != (2, 2, RATE * 4):
            raise ValueError("Expected 44.1 kHz stereo 16-bit PCM WAV")
        duration = wav.getnframes() / wav.getframerate()
        count = int(np.ceil(duration / STEP))
        for start in range(0, count, BLOCK):
            print(f"Separating harmonic and percussive sounds {round(100 * start / count)}%", flush=True)
            size = min(BLOCK, count - start)
            # Context for the median filters, the previous frame and centered windows.
            left = (start - 10) * HOP - WINDOW // 2
            length = (size + 19) * HOP + WINDOW
            wav.setpos(max(0, left * 4))
            raw = wav.readframes((length + min(0, left)) * 4)
            stereo = np.frombuffer(raw, "<i2").reshape(-1, 2).astype(np.float32)
            mono = stereo.mean(axis=1)
            if np.std(mono) < .1 * np.std(stereo):
                mono = stereo[:, 0]
            audio = signal.resample_poly(mono / 32768, 1, 4)
            pad = max(0, -left)
            audio = np.pad(audio, (pad, length - pad - len(audio)))
            frames = np.lib.stride_tricks.sliding_window_view(audio, WINDOW)[::HOP]
            spectrum = np.abs(fft.rfft(frames * window))
            horizontal = ndimage.median_filter(spectrum, size=(17, 1))
            vertical = ndimage.median_filter(spectrum, size=(1, 17))
            mask = horizontal ** 2 / (horizontal ** 2 + vertical ** 2 + 1e-10)
            harmonic = spectrum * mask
            drums = spectrum - harmonic

            def flux(magnitude):
                change = np.diff(np.log1p(magnitude), axis=0, prepend=magnitude[:1])
                return np.maximum(change, 0).mean(axis=1)

            # Favor melody over sub-bass and cymbals. A log-frequency pitch contour
            # lets the same riff map to the same frets even in a different section.
            melody = harmonic[:, 8:155] * frequencies[8:155] ** .55
            pitch = 69 + 12 * np.log2(frequencies[melody.argmax(axis=1) + 8] / 440)
            level = np.sqrt(np.mean(spectrum ** 2, axis=1))
            tonal = np.sqrt(np.mean(harmonic ** 2, axis=1))
            brightness = np.sum(drums * frequencies, axis=1) / (drums.sum(axis=1) + 1e-8)
            # Keep separate attacks for kick, snare, hat, tom and cymbal.
            bands = [flux(drums[:, lo:hi]) for lo, hi in [(3, 12), (33, 200), (310, 513), (12, 33), (200, 310)]]
            block = np.column_stack((flux(drums), flux(harmonic), level, tonal, pitch, brightness, *bands, harmonic[:, 10:125]))
            blocks.append(block[10:10 + size])
    if not blocks:
        raise ValueError("Empty audio file")
    return duration, np.concatenate(blocks).T


def track_beats(onsets):
    # Estimate the quarter-note period, then allow local drift via a dynamic
    # program rewarding strong onsets and penalizing departures from that period.
    pulse = ndimage.gaussian_filter1d(onsets, 1.5)
    corr = signal.correlate(pulse - pulse.mean(), pulse - pulse.mean())[len(pulse) - 1:]
    periods = np.arange(round(60 / 180 / STEP), round(60 / 72 / STEP) + 1)
    corr = np.pad(corr, (0, 2 * periods[-1] + 1))
    prior = np.exp(-1.1 * np.log(60 / (periods * STEP * 120)) ** 2)
    period = periods[np.argmax((corr[periods] + .4 * corr[2 * periods]) * prior)]
    gaps = np.arange(round(period * .72), round(period * 1.33))
    penalty = 18 * np.log(gaps / period) ** 2
    score = np.zeros(len(pulse))
    previous = np.full(len(pulse), -1)
    for i, strength in enumerate(pulse):
        score[i] = strength
        if i >= gaps[0]:
            n = min(i - gaps[0] + 1, len(gaps))
            options = score[i - gaps[:n]] - penalty[:n]
            best = options.argmax()
            if options[best] > 0:
                previous[i] = i - gaps[best]
                score[i] += options[best]
    i = score.argmax()
    beats = []
    while i >= 0:
        beats.append(i)
        i = previous[i]
    beats = np.array(beats[::-1])
    if len(beats) > 2:
        period = (beats[-1] - beats[0]) / (len(beats) - 1)
    return beats, round(60 / (period * STEP), 2)


def match_riffs(times, pitches, tonal, contour):
    # Reuse the fingering of a four-note figure even when it returns in another
    # key. Require both the intervals and the rhythm, not just a rising gesture.
    patterns = {}
    mapped = contour.copy()
    i = 0
    while i + 4 <= len(times):
        phrase = slice(i, i + 4)
        if not tonal[phrase].all() or np.ptp(pitches[phrase]) < 2:
            i += 1
            continue
        rhythm = tuple(np.round(np.diff(times[phrase]) / .05))
        key = (tuple(np.diff(pitches[phrase])), rhythm)
        previous = patterns.setdefault(key, i)
        if previous + 4 <= i:
            mapped[phrase] = mapped[previous:previous + 4]
            i += 4
        else:
            i += 1
    return mapped


def drum_charts(events, pulse, attacks, bands, cutoff):
    # Pool a short transient so nearly simultaneous kick and cymbal strikes
    # become a single paired hit. Softer subdivisions enter at higher levels.
    energy = ndimage.maximum_filter1d(bands, 5, axis=1)[:, events]
    weights = energy / np.maximum(np.percentile(energy, 95, axis=1, keepdims=True), .01)
    weights *= np.array([1.2, 1, 1, .8, .8])[:, None]
    result = {}
    for name, width, spacing, threshold, beat_weight, pair in [
        ("Easy", 3, .55, .82, 2, np.inf),
        ("Medium", 4, .28, .52, 1.3, 1.02),
        ("Hard", 5, .18, .32, .85, .85),
        ("Expert", 5, .105, .16, .55, .58),
    ]:
        priority = attacks + pulse * beat_weight
        blocked = np.zeros(events[-1] + 1, dtype=bool)
        radius = int(np.ceil(spacing / STEP))
        selected = []
        for k in np.argsort(-priority, kind="stable"):
            frame = events[k]
            time = round(float((frame + 2) * STEP), 3)
            if priority[k] < threshold or blocked[frame] or time > cutoff:
                continue
            blocked[max(0, frame - radius + 1):frame + radius] = True
            selected.append(k)
        chart = []
        previous_pair = -2
        for k in sorted(selected):
            time = round(float((events[k] + 2) * STEP), 3)
            # When several kit pieces strike together, bring out the quieter
            # part after two repeated hits instead of charting only the kick.
            voice = weights[:width, k].copy()
            if len(chart) >= 2 and chart[-1]["lanes"] == chart[-2]["lanes"]:
                voice[chart[-1]["lanes"]] *= .60
            ranked = np.argsort(-voice)
            first, second = map(int, ranked[:2])
            lanes = [first]
            if weights[first, k] < .09:
                lanes = [int([0, 2, 1, 2][k % 4])]
            elif time - previous_pair >= spacing * 3 and weights[second, k] >= pair and weights[second, k] > .55 * weights[first, k]:
                lanes.append(second)
                previous_pair = time
            chart.append({"time": time, "lanes": sorted(lanes), "duration": 0})
        result[name] = chart
    # Thin a sparse groove on easier levels rather than invent extra strikes.
    harder = []
    for chart in reversed(list(result.values())):
        while len(chart) > 2 and chart in harder:
            del chart[1::4]
        harder.append(chart)
    return result


def piano_charts(events, pulse, attacks, spectrum, level, tonal, cutoff):
    # Compare the ringing strings just after each attack to the preceding chord.
    before = spectrum[:, np.maximum(events - 4, 0)]
    after = spectrum[:, events + 6]
    rise = np.maximum(after - before, 0)
    peaks = after == ndimage.maximum_filter1d(after, 5, axis=0)
    voices = rise * peaks
    first = voices.argmax(axis=0)
    ix = np.arange(len(events))
    strength = voices[first, ix]
    bins = np.arange(len(spectrum))[:, None] + 10
    ratio = bins / (first + 10)
    # Don't chart a note's own overtones as extra fingers.
    independent = (np.abs(ratio - np.rint(ratio)) > .045) & (np.abs(1 / ratio - np.rint(1 / ratio)) > .045)
    second = (voices * independent).argmax(axis=0)
    balance = (voices * independent)[second, ix] / np.maximum(strength, 1e-6)
    pitched = (strength > .2 * after.max(axis=0)) & (tonal[events + 6] > .55 * level[events + 6])
    if pitched.sum() < 2:
        return None, False
    # Refine each peak to a fractional FFT bin before snapping to semitones.
    def midi(indices):
        mid = after[indices, ix]
        left = after[np.maximum(indices - 1, 0), ix]
        right = after[np.minimum(indices + 1, len(after) - 1), ix]
        offset = .5 * (right - left) / np.maximum(2 * mid - left - right, 1e-6)
        return np.rint(69 + 12 * np.log2((indices + 10 + np.clip(offset, -.5, .5)) * RATE / WINDOW / 440)).astype(int)

    lead, harmony = midi(first), midi(second)
    register = np.sort(lead[pitched])

    def lane(pitch, width):
        rank = (np.searchsorted(register, pitch) + np.searchsorted(register, pitch, "right")) / (2 * len(register))
        return width - 1 - min(width - 1, int(rank * width))

    times = (events + 2) * STEP
    weight = np.minimum(strength / max(np.percentile(strength[pitched], 85), 1e-6), 1.5)
    result = {}
    for name, width, gap, threshold, pair in [
        ("Easy", 3, .50, .60, np.inf), ("Medium", 4, .26, .36, .78),
        ("Hard", 5, .17, .21, .54), ("Expert", 5, .11, .10, .34),
    ]:
        priority = weight + .45 * attacks + gap * pulse
        blocked = np.zeros(len(level), dtype=bool)
        radius = int(np.ceil(gap / STEP))
        selected = []
        for k in np.argsort(-priority, kind="stable"):
            frame = events[k]
            if not pitched[k] or times[k] > cutoff or blocked[frame] or (priority[k] < threshold and len(selected) >= 2):
                continue
            blocked[max(0, frame - radius + 1):frame + radius] = True
            selected.append(k)
        selected.sort()
        chart = []
        last_pair = -2
        for j, k in enumerate(selected):
            time = float(times[k])
            keys = {lane(lead[k], width): int(lead[k])}
            fingers = [first[k]]
            other = lane(harmony[k], width)
            if balance[k] >= pair and other not in keys and time - last_pair >= gap * 3:
                keys[other] = int(harmony[k])
                fingers.append(second[k])
                last_pair = time
            stop = min(cutoff, time + 2, times[selected[j + 1]] - .10 if j + 1 < len(selected) else cutoff)
            end = events[k] + 6
            while end * STEP < stop and np.all(spectrum[fingers, end] >= .28 * after[fingers, k]):
                end += 1
            hold = min(end * STEP, stop) - time
            chart.append({"time": round(time, 3), "lanes": sorted(keys), "midi": [keys[i] for i in sorted(keys)],
                          "duration": round(float(hold), 3) if hold >= .34 else 0})
        result[name] = chart
    # Piano-like recordings have varied, pitched attacks followed by a decay.
    decay = spectrum[first, events + 18] / np.maximum(after[first, ix], 1e-6)
    ringing = pitched & (decay > .12) & (decay < .95)
    active = level > .05 * np.percentile(level, 95)
    midrange = np.linalg.norm(spectrum[:, active], axis=0) / (level[active] * np.sqrt(WINDOW // 2 + 1))
    return result, bool(ringing.mean() > .38 and len(np.unique(register)) >= 5 and np.median(midrange) > .82)


def charts(duration, data):
    drums, melody, level, tonal, pitch, brightness = data[:6]
    bands = data[6:11]
    if level.max() < 1e-5:
        raise ValueError("Audio contains no audible signal")

    def normalize(values):
        contrast = np.maximum(values - ndimage.median_filter(values, 17), 0)
        return np.minimum(contrast / max(np.percentile(contrast, 98), 1e-6), 2)

    percussion = normalize(drums)
    accents = percussion + normalize(melody)
    # A decaying transient can move from the percussive mask into the harmonic
    # mask. Don't treat that crossover as a second attack.
    accents[2:-2][level[4:] < .35 * level[:-4]] = 0
    beats, bpm = track_beats(accents)
    print(f"Mapping notes at {bpm} BPM", flush=True)
    peaks = signal.find_peaks(accents, distance=7, prominence=.13)[0]
    # Snap strong attacks to their measured time, not a fixed subdivision grid.
    distance = ndimage.distance_transform_edt(~np.isin(np.arange(len(level)), peaks))
    fillers = beats[distance[beats] > .09 / STEP]
    events = np.union1d(peaks, fillers)
    loud = np.percentile(level, 95)
    local_level = ndimage.maximum_filter1d(level, 9)
    active = local_level > max(loud * .025, 1e-5)
    events = events[active[events] & (events * STEP <= duration - .4)]
    if not len(events):
        raise ValueError("No playable events found")
    beat_dist = ndimage.distance_transform_edt(~np.isin(np.arange(len(level)), beats))
    pulse = np.exp(-.5 * (beat_dist[events] * STEP / .06) ** 2)
    strength = accents[events]
    # Read just past the transient; quantize recurring notes consistently across
    # the entire track. Unpitched passages use drum timbre instead of pitch.
    after = np.minimum(events + 6, len(level) - 1)
    is_tonal = tonal[after] > np.maximum(.38 * level[after], .2 * local_level[events])
    notes = np.round(ndimage.median_filter(pitch, 7)[after])
    # Rank distinct semitones by their mid-percentiles so rare bass notes don't
    # squeeze a whole melody into the highest one or two lanes.
    pitches = np.sort(notes[is_tonal])
    contour = (np.searchsorted(pitches, notes) + np.searchsorted(pitches, notes, "right")) / max(2 * len(pitches), 1)
    contour = np.where(is_tonal, contour, np.clip(brightness[events] / 3200, 0, 1))
    # A one-pitch loop (e.g. repeated kicks) has no useful melodic contour.
    # Use its beat positions as a recurring fingering pattern, keeping its attacks.
    if np.ptp(np.percentile(contour, [10, 90])) < .12:
        beat_index = np.searchsorted((beats[:-1] + beats[1:]) / 2, events)
        contour = np.array([0, .5, 1, .5, 0, .25, .75, .25])[beat_index % 8]
        strength = strength + np.where(beat_index % 4 == 0, 1, 0)
    # Compensate for the lead time of the centered onset detection window.
    hit = (events + 2) * STEP
    cutoff = np.floor((duration - .4) * 1000) / 1000
    result = {}
    for name, lanes, spacing, threshold, beat_weight, chord in [
        ("Easy", 3, .55, .78, 2, np.inf),
        ("Medium", 4, .28, .55, 1.35, 3.25),
        ("Hard", 5, .19, .35, .95, 2.55),
        ("Expert", 5, .115, .19, .65, 1.8),
    ]:
        priority = strength + beat_weight * pulse
        blocked = np.zeros(len(level), dtype=bool)
        selected = []
        radius = int(np.ceil(spacing / STEP))
        for k in np.argsort(-priority, kind="stable"):
            event = events[k]
            if priority[k] < threshold or blocked[event] or hit[k] > cutoff:
                continue
            blocked[max(0, event - radius + 1):event + radius] = True
            selected.append(k)
        selected.sort()
        fingering = match_riffs(hit[selected], notes[selected], is_tonal[selected], contour[selected])
        chart = []
        last_chord = -2
        for j, k in enumerate(selected):
            time = round(float(hit[k]), 3)
            lane = min(lanes - 1, int(fingering[j] * lanes))
            frets = [lane]
            if strength[k] >= chord and time - last_chord > spacing * 3:
                frets = sorted([lane, lane + 2 if lane + 2 < lanes else lane - 2])
                last_chord = time
            stop = min(cutoff, hit[selected[j + 1]] - .085 if j + 1 < len(selected) else duration)
            hold = 0
            if is_tonal[k] and stop - time >= .38:
                end = after[k]
                while end < len(level) and end * STEP < stop and tonal[end] >= tonal[after[k]] * .35 and abs(pitch[end] - notes[k]) < 1.5:
                    end += 1
                if end * STEP - time >= .38:
                    hold = min(stop, end * STEP) - time
            chart.append({"time": time, "lanes": frets, "duration": round(float(hold), 3)})
        # Sparse mixes may have no extra attacks to add. Voice the strongest
        # existing accents as chords rather than inventing off-beat notes.
        if chart and chart in result.values():
            for j in np.argsort(-priority[selected], kind="stable"):
                note = chart[j]
                if len(note["lanes"]) == 1:
                    lane = note["lanes"][0]
                    note["lanes"] = sorted([lane, (lane + 2) % lanes])
                else:
                    note["lanes"] = [note["lanes"][0]]
                if chart not in result.values():
                    break
        result[name] = chart
    kit = drum_charts(events, pulse, percussion[events] + .16 * strength, np.array(bands), cutoff)
    piano, piano_like = piano_charts(events, pulse, normalize(melody)[events], data[11:], level, tonal, cutoff)
    return {"bpm": bpm, "beats": np.round((beats + 2) * STEP, 3).tolist(), "charts": result, "drums": kit,
            "piano": piano, "pianoLike": piano_like}


if __name__ == "__main__":
    analysis = charts(*features(sys.argv[1]))
    with open(sys.argv[2], "w", encoding="utf-8") as output:
        json.dump(analysis, output, separators=(",", ":"), allow_nan=False)
    print("Charts complete", flush=True)
