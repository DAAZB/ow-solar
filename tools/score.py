"""Fit the user's isolated instruments and End Times to banks of oscillators.

Run python tools/score.py with numpy and ffmpeg available. Only the synthesis
parameters go into site/js/score.js. The reference recordings stay local in
ref/audio (gitignored); see README.md for attribution.
"""
from base64 import b64encode
from pathlib import Path
import subprocess

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "ref/audio"
RATE = 24000
LOOP = round(64 * 60 / 92 * RATE)
# final.mp4 starts 9.42 s into the album track. The in-game mix fades
# during the first seconds of contraction, before the next phrase begins.
END_TIMES_CUT = 87.5

# Instrument, time between measurements (ms), maximum simultaneous partials.
# Long windows resolve the slow beating in the pads and the low piano notes.
# Shorter windows follow the whistle's pitch bends and the banjo's attacks.
VOICES = {
    "ember": ("drums", 12, 6),
    "rock": ("whistling", 10, 6),
    "brittle": ("banjo", 15, 24),
    "giant": ("flute", 22, 5),
    "dark": ("harmonica", 18, 19),
    "sixth": ("piano", 22, 16),
    "stranger": ("newtraveler 061021 AP", 22, 8),
    "endTimes": (None, 22, 23),
}


def read(name):
    path = REF / "AudioClip" / f"OW_TravelerTheme_{name}.wav" if name else REF / "10 - End Times.mp3"
    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2",
                                   "-ar", str(RATE), "-f", "f32le", "pipe:1"])
    left, right = np.frombuffer(pcm, "<f4").reshape(-1, 2).T
    if name:
        # The bowed part has one extra sample after resampling.
        assert abs(len(left) - LOOP) <= 1
        left, right = left[:LOOP], right[:LOOP]
    else:
        length = round(END_TIMES_CUT * RATE)
        left, right = left[:length].copy(), right[:length].copy()
        fade = np.linspace(1, 0, round(1.85 * RATE))
        for channel in (left, right):
            channel[-len(fade):] *= fade * fade * (3 - 2 * fade)
    return (left + right) * .5, (left - right) * .5


def partials(x, hop_ms, limit, low, high, loop):
    hop = round(hop_ms * RATE / 1000)
    half = 2 * hop
    nfft = 1 << (8 * half - 1).bit_length()
    window = np.hanning(2 * half + 1)
    # Use a zero-centred window. Each measured phase refers to the exact
    # centre of a synthesis envelope, independent of FFT padding and pitch.
    rotate = np.exp(2j * np.pi * half * np.arange(nfft // 2 + 1) / nfft)
    padded = np.pad(x, half + hop, mode="wrap" if loop else "constant")
    windows = np.lib.stride_tricks.sliding_window_view(padded, len(window))
    frames = bytearray()
    # Extra anchors on each side let the player crossfade across the seam.
    for start in range(0, len(x) + hop, 64 * hop):
        block = windows[hop + start:hop + min(start + 64 * hop, len(x) + hop):hop]
        spectrum = np.fft.rfft(block * window, nfft) * (rotate * (2 / window.sum()))
        amps = np.abs(spectrum)
        for mag, row in zip(amps, spectrum):
            # Suppress very quiet room noise and window sidelobes.
            cutoff = max(.000025, .007 * mag[int(low*nfft/RATE):int(high*nfft/RATE)].max())
            k = 1 + np.flatnonzero((mag[1:-1] > cutoff) & (mag[1:-1] >= mag[:-2])
                                    & (mag[1:-1] > mag[2:]))
            k = k[(k * RATE >= low * nfft) & (k * RATE < high * nfft)]
            # Protect quiet upper harmonics from masking by strong bass.
            weight = np.minimum(3, 1 + k * (RATE / nfft / 1900))
            k = k[(mag[k] * weight).argsort()[::-1][:limit]]
            frames.append(len(k))
            if not len(k):
                continue
            # A parabolic fit in log amplitude gives sub-bin tuning. Store
            # frequency in fifths of a Hz, level in dB and phase in turns.
            a, b, c = np.log(np.maximum([mag[k-1], mag[k], mag[k+1]], 1e-12))
            delta = .5 * (a - c) / (a - 2*b + c)
            freq = np.rint((k + delta) * RATE * 5 / nfft).astype(int)
            db = (b - .25 * (a - c) * delta) * (20 / np.log(10))
            level = np.rint(240 + db * 2.5).clip(0, 255)
            phase = np.rint(np.angle(row[k]) * (128 / np.pi))
            frames.extend(np.array([freq, freq >> 8, level, phase]).T.astype("u1").tobytes())
    return hop, frames


def texture(x, hop, loop):
    # Robust noise floor in three octave bands. The median ignores narrow
    # tonal peaks. Convert the power of the Hann-windowed spectrum to RMS.
    half = max(hop, 240)
    padded = np.pad(x, (half, half + hop), mode="wrap" if loop else "constant")
    windows = np.lib.stride_tricks.sliding_window_view(padded, 2 * half + 1)[::hop]
    window = np.hanning(2 * half + 1)
    power = np.abs(np.fft.rfft(windows * window, axis=1)) ** 2
    edges = np.rint(np.array([1200, 2600, 5300, 11000]) * len(window) / RATE).astype(int)
    bands = []
    for lo, hi in zip(edges, edges[1:]):
        estimate = np.median(power[:, lo:hi], axis=1) * (hi-lo) / np.log(2)
        rms = np.sqrt(2 * estimate / (len(window) * np.sum(window**2)))
        bands.append(np.rint(240 + 50 * np.log10(rms + 1e-8)).clip(0, 255))
    return np.stack(bands, axis=1).astype("u1").tobytes()


def pack(data):
    text = b64encode(data).decode("ascii")
    return "`\n" + "\n".join(text[i:i+120] for i in range(0, len(text), 120)) + "\n`"


def build(key, name, hop_ms, limit):
    mid, side = read(name)
    layers = []
    for channel, signal in enumerate([mid, side]):
        if not np.any(signal):
            continue
        bands = [(hop_ms, limit, 18, 11000)]
        if name == "drums":
            # Separate the drumhead resonance from the very short stick hits.
            bands = [(hop_ms, limit, 30, 550), (5, 8, 550, 11000)]
        if not name:
            bands = [(hop_ms, limit, 18, 1750), (16, 10, 1750, 11000)]
        for step, count, low, high in bands:
            hop, data = partials(signal, step, count, low, high, bool(name))
            noise = ""
            if high == 11000:
                noise = ",noise:" + pack(texture(signal, hop, bool(name)))
            layers.append(f'{{channel:{channel},hop:{hop},tones:{pack(data)}{noise}}}')
    return f"  {key}:{{length:{len(mid)},layers:[" + ",\n".join(layers) + "]}"


if __name__ == "__main__":
    parts = []
    for key, spec in VOICES.items():
        parts.append(build(key, *spec))
        print(key, len(parts[-1]), "bytes", flush=True)
    header = ("'use strict';\n// Generated with tools/score.py. Packed oscillator controls "
              "(count, frequency, dB, phase).\nconst musicScore={rate:24000,\n")
    (ROOT / "site/js/score.js").write_text(header + ",\n".join(parts) + "\n};\n", encoding="ascii", newline="\n")
