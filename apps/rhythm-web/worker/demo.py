"""Render an original synth-pop track locally, with no samples or network access."""

import sys
import wave

import numpy as np
from scipy.signal import butter, sosfilt

RATE = 44100
BEAT = 60 / 124
TAU = 2 * np.pi


def render(path):
    print("Synthesizing demo", flush=True)
    rng = np.random.default_rng(327)
    mix = np.zeros((round((28 * 4 * BEAT + 1) * RATE), 2), dtype=np.float32)

    def add(beat, sound, pan=0):
        start = round(beat * BEAT * RATE)
        dest = mix[start:start + len(sound)]
        dest += sound[:len(dest), None] * np.sqrt([1 - pan, 1 + pan])

    def clock(seconds):
        return np.arange(round(seconds * RATE)) / RATE

    def tone(beat, midi, length, voice, volume, pan=0):
        t = clock(length * BEAT)
        phase = TAU * 440 * 2 ** ((midi - 69) / 12) * t
        if voice == "bass":
            sound = np.tanh(1.5 * np.sin(phase) + .55 * np.sin(phase * 2)) * np.exp(-1.6 * t)
        elif voice == "pad":
            sound = (np.sin(phase * .997) + np.sin(phase * 1.003)) * .5 * np.minimum(t * 6, 1)
        else:
            # Bell-like FM attack fading into a gently vibrating sustained note.
            phase += .22 * np.sin(TAU * 5 * t)
            sound = np.sin(phase + 1.3 * np.sin(phase * 2) * np.exp(-13 * t)) * (.42 + .58 * np.exp(-6 * t))
        sound *= volume * np.minimum(t * 250, 1) * np.minimum((t[-1] - t) * 24, 1)
        add(beat, sound, pan)
        if voice == "lead":
            add(beat + .75, sound * .21, -.55)
            add(beat + 1.5, sound * .09, .55)

    t = clock(.46)
    kick = .66 * np.sin(TAU * (49 * t + 3.1 * (1 - np.exp(-50 * t)))) * np.exp(-10 * t)
    noise = rng.standard_normal(len(t))
    snare = (.16 * np.sin(TAU * 194 * t) + .16 * sosfilt(butter(2, .06, "high", output="sos"), noise)) * np.exp(-16 * t)
    hat = .085 * sosfilt(butter(3, .36, "high", output="sos"), noise)
    # F#m7, Dmaj7, Aadd9, E6. Each line of the hook spans two bars.
    chords = [(42, 57, 61, 64), (38, 54, 57, 61), (33, 52, 59, 61), (40, 56, 59, 61)]
    hook = [(0, 73, .7), (.75, 76, .23), (1, 78, .86), (2, 76, .4), (2.5, 73, .45),
            (3.25, 69, .65), (4, 71, .45), (4.5, 73, 1.25), (6, 69, .44), (6.5, 66, 1.3)]
    for bar in range(28):
        start = 4 * bar
        root, *chord = chords[bar % 4]
        breakdown = 12 <= bar < 16
        for i, pitch in enumerate(chord):
            tone(start, pitch, 3.95, "pad", .09, (i - 1) * .64)
        if bar == 27:
            add(start, kick)
            tone(start, root, 3.6, "bass", .34)
            tone(start, 73, 3.7, "lead", .25)
            break
        for i in range(8):
            beat = start + i / 2
            if not breakdown or i == 0:
                if i % 2 == 0:
                    add(beat, kick)
                if i in (2, 6) and bar >= 2:
                    add(beat, snare)
                add(beat, hat * np.exp((-26 if i % 2 else -55) * t), .32 if i % 2 else -.32)
            if bar < 4 or breakdown or bar >= 16:
                pitch = chord[(0, 1, 2, 1, 0, 2, 1, 2)[i]] + 12
                tone(beat, pitch, .42, "lead", .13 if bar < 16 else .075, (-1) ** i * .43)
        if not breakdown:
            for at, interval, length in [(0, 0, .86), (1, 12, .4), (1.5, 0, .78), (2.5, 7, .44), (3, 0, .43), (3.5, 12, .4)]:
                tone(start + at, root + interval, length, "bass", .24)
        if bar in (3, 11, 15, 23):
            for i in range(4):
                add(start + 3 + i / 4, snare * (.45 + i * .15), i / 4 - .4)
        if bar % 2 == 0 and (4 <= bar < 12 or 16 <= bar < 26):
            for at, pitch, length in hook:
                if bar % 4 == 2 and at >= 4:
                    pitch += 7
                tone(start + at, pitch, length, "lead", .26)

    print("Writing stereo WAV", flush=True)
    mix[-RATE:] *= np.linspace(1, 0, RATE)[:, None]
    with wave.open(str(path), "wb") as out:
        out.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes((np.tanh(mix * 1.35) * 31500).astype("<i2").tobytes())


if __name__ == "__main__":
    render(sys.argv[1])
