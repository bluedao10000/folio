#!/usr/bin/env python3
"""Render original interaction sounds from [{time: seconds, type, pan?, gain?}].

python3 tools/maomao/foley.py --events events.json --duration 24 --out foley.wav
Python standard library only. Pan runs from -1 (left) to 1 (right). Gain is linear.
"""

import argparse
import json
import math
import random
import sys
import wave
from array import array
from pathlib import Path

RATE = 48_000


def render_event(mix, event):
    start = round(event["time"] * RATE)
    kind = event["type"]
    pan = event.get("pan", 0)
    gain = event.get("gain", 1)
    if not 0 <= start < len(mix) // 2 or not -1 <= pan <= 1 or not math.isfinite(gain) or gain < 0:
        raise ValueError(f"Invalid event position or gain: {event}")

    # A separate seed keeps all other cues identical when an edit moves one tap.
    rng = random.Random(f"{kind}:{start}")
    variation = rng.uniform(0.95, 1.05)

    def layer(ms, length_ms, level, samples, offset=0):
        first = start + round(ms * RATE / 1000)
        count = min(round(length_ms * RATE / 1000), len(mix) // 2 - first)
        if count <= 0:
            return
        angle = (1 + max(-1, min(1, pan + offset))) * math.pi / 4
        left = gain * level * math.cos(angle)
        right = gain * level * math.sin(angle)
        for i, value in enumerate(samples(count)):
            pos = (first + i) * 2
            mix[pos] += left * value
            mix[pos + 1] += right * value

    def mode(ms, hz, level, decay, bend=0, offset=0, attack=0.8):
        # Damped resonances with a small pitch transient at the contact point.
        def samples(n):
            phase = 0
            step = math.tau * hz * variation / RATE
            bend_step = math.exp(-1000 / (RATE * decay * 0.6))
            pitch = bend
            amplitude = 1
            loss = math.exp(-1000 / (RATE * decay))
            rise = 1000 / (RATE * attack)
            for i in range(n):
                phase += step * (1 + pitch)
                yield min(i * rise, 1) * amplitude * math.sin(phase)
                amplitude *= loss
                pitch *= bend_step

        layer(ms, 8 * decay, level, samples, offset)

    def brush(ms, length_ms, level, width, offset=0):
        # Band-limited rustle from a sleeve or petals, with soft edges.
        def samples(n):
            slow = fast = 0
            for i in range(n):
                noise = rng.uniform(-1, 1)
                fast += width * (noise - fast)
                slow += width * 0.20 * (noise - slow)
                yield (fast - slow) * math.sin(math.pi * i / n) ** 2

        layer(ms, length_ms, level, samples, offset)

    def wood(ms, hz, level, decay):
        mode(ms, hz, level, decay, bend=0.07)
        mode(ms, hz * 2.72, level * 0.47, decay * 0.51)
        mode(ms, hz * 4.26, level * 0.22, decay * 0.23)
        brush(ms, 11, level * 0.52, 0.53)

    def glass(ms, hz, level, decay, offset=0):
        mode(ms, hz, level, decay, offset=offset, attack=4)
        mode(ms, hz * 1.006, level * 0.43, decay * 0.76, offset=-offset, attack=5)
        mode(ms, hz * 2.37, level * 0.24, decay * 0.53, offset=offset)
        mode(ms, hz * 3.91, level * 0.08, decay * 0.26, offset=offset)

    if kind == "key":
        wood(0, rng.uniform(430, 710), rng.uniform(0.067, 0.104), 6)
        brush(3, 21, 0.047, 0.38)
    elif kind == "tap":
        wood(0, 610, 0.26, 16)
    elif kind == "roll":
        brush(0, 155, 0.32, 0.16, -0.20)
        brush(65, 197, 0.34, 0.09, 0.18)
        mode(10, 175, 0.20, 61, bend=1.12, attack=14)
        brush(195, 75, 0.12, 0.33, 0.25)
    elif kind == "jump":
        wood(0, 333, 0.19, 18)
        mode(8, 541, 0.15, 44, bend=-0.55, attack=7)
        brush(2, 126, 0.24, 0.13)
    elif kind == "land":
        wood(0, 272, 0.29, 24)
        mode(1, 143, 0.25, 39, bend=0.48)
        brush(0, 68, 0.18, 0.12)
    elif kind == "throw":
        wood(0, 765, 0.28, 21)
        brush(0, 142, 0.28, 0.20, -0.18)
        brush(57, 155, 0.19, 0.33, 0.20)
        glass(14, 1847, 0.068, 66)
    elif kind == "bounce":
        mode(0, 222, 0.42, 47, bend=1.1)
        wood(5, 457, 0.18, 31)
        brush(0, 51, 0.17, 0.19)
    elif kind in ("bloom", "sparkle"):
        glass(0, 1376 if kind == "bloom" else 1659, 0.18, 174, -0.21)
        glass(43, 2371, 0.064, 146, 0.27)
        brush(4, 287, 0.089, 0.29)
        for ms in (90, 146, 217, 320):
            brush(ms, 53, 0.066, 0.47, rng.uniform(-0.44, 0.44))
    elif kind == "send":
        wood(0, 464, 0.31, 17)
        mode(12, 746, 0.21, 39, bend=-0.51, attack=6)
        brush(4, 117, 0.18, 0.22)
    elif kind == "reply":
        mode(0, 394, 0.34, 55, bend=0.47, attack=3)
        glass(9, 1087, 0.12, 101, 0.12)
    elif kind == "suggest":
        wood(0, 564, 0.22, 17)
        wood(53, 813, 0.14, 19)
        brush(9, 103, 0.11, 0.27)
    elif kind == "select":
        wood(0, 726, 0.24, 16)
    elif kind == "end":
        glass(0, 1025, 0.145, 265, 0.17)
        brush(4, 296, 0.058, 0.17)
    else:
        raise ValueError(f"Unknown foley type: {kind!r}")


def master(mix):
    # A pair of quiet early reflections widens the centre without shifting the
    # direct transient. Work backwards so a reflection cannot feed another one.
    left_delay, right_delay = round(RATE * 0.0082), round(RATE * 0.0134)
    for pos in range(len(mix) - 2, -1, -2):
        if pos >= 2 * left_delay:
            mix[pos] += mix[pos - 2 * left_delay + 1] * 0.091
        if pos >= 2 * right_delay:
            mix[pos + 1] += mix[pos - 2 * right_delay] * 0.074
    fade = min(len(mix) // 2, RATE // 100)
    for i in range(fade):
        mix[-2 * i - 1] *= i / fade
        mix[-2 * i - 2] *= i / fade

    # Keep quiet keys audible and gently round only the loudest impacts.
    # An unusually busy frame should never lower the rest of the soundtrack.
    def sample(x):
        x *= 1.75
        if abs(x) > 0.45:
            x = math.copysign(0.45 + 0.25 * math.tanh((abs(x) - 0.45) / 0.25), x)
        return round(x * 32767)

    return array("h", map(sample, mix))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--events", required=True, type=Path)
    parser.add_argument("--duration", required=True, type=float)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    events = json.loads(args.events.read_text(encoding="utf-8"))
    if not isinstance(events, list) or not events or not math.isfinite(args.duration) or args.duration <= 0:
        parser.error("Expected a nonempty event array and a positive duration")
    frames = round(args.duration * RATE)
    mix = array("d", [0]) * (2 * frames)
    for event in events:
        render_event(mix, event)

    pcm = master(mix)
    peak = max(map(abs, pcm)) / 32768
    if not peak:
        parser.error("Soundtrack is silent or invalid")
    if sys.byteorder != "little":
        pcm.byteswap()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(args.out), "wb") as stream:
        stream.setparams((2, 2, RATE, frames, "NONE", "not compressed"))
        stream.writeframes(pcm.tobytes())
    print(f"Foley: {len(events)} events, {frames} stereo frames, peak {20 * math.log10(peak):.1f} dBFS")


if __name__ == "__main__":
    main()
