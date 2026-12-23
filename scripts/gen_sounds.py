"""모각실 배경음 루프 6종(빗소리·도서관·모닥불·카페·백색소음·파도)을 합성해 MP3로 저장한다.

필요: numpy, ffmpeg(libmp3lame). 실행: python3 scripts/gen_sounds.py
출력: public/sounds/{rain,library,fire,cafe,white,waves}.mp3 (각 16초, 모노 44.1kHz 40kbps)
모든 필터를 FFT 순환 필터로 적용하고 이벤트를 modulo로 감아 루프 이음매가 없다.
합계 480KB 이하(배경음 예산 500KB).
"""
from __future__ import annotations

import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
DUR = 16.0
N = int(SR * DUR)
BITRATE = "40k"

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "..", "public", "sounds")
os.makedirs(OUT_DIR, exist_ok=True)

rng = np.random.default_rng(20261223)


def shaped_noise(gain_fn) -> np.ndarray:
    """백색 잡음을 주파수 응답 gain_fn(f)로 순환 필터링한다."""
    white = rng.standard_normal(N)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(N, 1 / SR)
    spec *= gain_fn(freqs)
    spec[0] = 0
    return np.fft.irfft(spec, n=N)


def bandpass(lo: float, hi: float, slope: float = 2.0):
    def gain(f):
        f = np.maximum(f, 1e-6)
        low_part = 1.0 / np.sqrt(1.0 + (lo / f) ** (2 * slope))
        high_part = 1.0 / np.sqrt(1.0 + (f / hi) ** (2 * slope))
        return low_part * high_part

    return gain


def lowpass(fc: float, slope: float = 2.0):
    def gain(f):
        f = np.maximum(f, 0.0)
        return 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * slope))

    return gain


def add_wrapped(buf: np.ndarray, start: int, event: np.ndarray, gain: float = 1.0) -> None:
    """이벤트를 buf의 start 위치에 더하고, 끝을 넘으면 앞쪽으로 감는다(루프 유지)."""
    n = len(event)
    start %= N
    if start + n <= N:
        buf[start : start + n] += event * gain
    else:
        first = N - start
        buf[start:] += event[:first] * gain
        buf[: n - first] += event[first:] * gain


def normalize(buf: np.ndarray, rms: float) -> np.ndarray:
    current = float(np.sqrt(np.mean(buf**2))) or 1.0
    out = buf * (rms / current)
    return np.clip(out, -0.95, 0.95)


def fade_event(n: int, attack: float = 0.02, release: float = 0.2) -> np.ndarray:
    env = np.ones(n)
    a = max(1, int(n * attack))
    r = max(1, int(n * release))
    env[:a] = np.linspace(0, 1, a)
    env[-r:] *= np.linspace(1, 0, r)
    return env


def make_rain() -> np.ndarray:
    t = np.arange(N) / SR
    base = shaped_noise(bandpass(320, 5200, 1.6))
    base /= np.max(np.abs(base)) + 1e-9
    mod = 0.86 + 0.1 * np.sin(2 * np.pi * 0.15 * t + 0.4) + 0.04 * np.sin(2 * np.pi * 0.55 * t + 1.1)
    rain = base * mod * 0.5

    # 빗방울: 짧게 떨어지는 공명음
    droplets = np.zeros(N)
    for _ in range(300):
        f0 = rng.uniform(1100, 2600)
        tau = rng.uniform(0.006, 0.022)
        dur = rng.uniform(0.04, 0.1)
        length = int(dur * SR)
        tt = np.arange(length) / SR
        sweep = f0 * (1.0 - 0.25 * tt / dur)
        phase = 2 * np.pi * np.cumsum(sweep) / SR
        env = np.exp(-tt / tau) * np.minimum(1.0, tt / 0.0015)
        tone = np.sin(phase) * env + 0.25 * rng.standard_normal(length) * env
        add_wrapped(droplets, int(rng.uniform(0, N)), tone, rng.uniform(0.05, 0.16))

    # 낮은 빗소리 배경
    rumble = shaped_noise(bandpass(60, 420, 1.2))
    rumble /= np.max(np.abs(rumble)) + 1e-9
    mix = rain + droplets + rumble * 0.22
    return normalize(mix, 0.12)


def make_library() -> np.ndarray:
    t = np.arange(N) / SR
    # 조용한 실내 공기 소리 (낮은 갈색 잡음 + 아주 옅은 고역)
    room = shaped_noise(lowpass(210, 1.6))
    room /= np.max(np.abs(room)) + 1e-9
    air = shaped_noise(bandpass(900, 4200, 1.2))
    air /= np.max(np.abs(air)) + 1e-9
    breathe = 0.8 + 0.16 * np.sin(2 * np.pi * 0.1 * t + 0.3) + 0.04 * np.sin(2 * np.pi * 0.35 * t)
    tone = (room * 0.7 + air * 0.06) * breathe

    # 책장 넘기는 소리 몇 번
    turns = np.zeros(N)
    for start_sec in (2.4, 8.1, 12.9, 17.2):
        dur = rng.uniform(0.42, 0.6)
        length = int(dur * SR)
        tt = np.arange(length) / SR
        noise = rng.standard_normal(length)
        # 간단한 대역 제한: 이동평균 차분
        smooth = np.convolve(noise, np.ones(24) / 24, mode="same")
        noise = noise - smooth
        smooth2 = np.convolve(noise, np.ones(48) / 48, mode="same")
        noise = noise - smooth2 * 0.55
        noise += 0.6 * shaped_noise(bandpass(500, 2400, 1.5))[:length] / 3.0
        swell = np.sin(np.pi * tt / dur) ** 1.6
        flutter = 0.75 + 0.25 * np.sin(2 * np.pi * 9 * tt + rng.uniform(0, 6))
        add_wrapped(turns, int(start_sec * SR), noise * swell * flutter, 0.085)
        # 살짝 찰칵하는 마무리
        click_len = int(0.03 * SR)
        click = rng.standard_normal(click_len) * np.exp(-np.arange(click_len) / (0.005 * SR))
        add_wrapped(turns, int((start_sec + dur - 0.02) * SR), click, 0.04)

    # 아주 작은 벽 시계 초침 (1초 간격, 부드럽게)
    ticks = np.zeros(N)
    tick_len = int(0.035 * SR)
    tt = np.arange(tick_len) / SR
    tick = np.sin(2 * np.pi * 1500 * tt) * np.exp(-tt / 0.005)
    for sec in range(20):
        add_wrapped(ticks, int(sec * SR + 0.12 * SR), tick, 0.018 if sec % 2 == 0 else 0.012)

    mix = tone * 0.6 + turns + ticks
    return normalize(mix, 0.055)


def make_fire() -> np.ndarray:
    t = np.arange(N) / SR
    # 낮게 타닥거리는 불길
    roar = shaped_noise(bandpass(70, 520, 1.3))
    roar /= np.max(np.abs(roar)) + 1e-9
    hiss = shaped_noise(bandpass(1200, 5200, 1.2))
    hiss /= np.max(np.abs(hiss)) + 1e-9
    flutter = 0.72 + 0.2 * np.sin(2 * np.pi * 0.25 * t + 0.2) + 0.08 * np.sin(2 * np.pi * 0.8 * t + 1.7)
    bed = (roar * 0.9 + hiss * 0.035) * flutter

    # 불똥·타닥 소리
    crackles = np.zeros(N)
    for _ in range(190):
        length = int(rng.uniform(0.012, 0.075) * SR)
        tt = np.arange(length) / SR
        tau = rng.uniform(0.003, 0.02)
        burst = rng.standard_normal(length)
        # 고역 강조: 1차 차분
        burst = np.diff(burst, prepend=0.0)
        env = np.exp(-tt / tau) * np.minimum(1.0, tt / 0.0008)
        amp = rng.uniform(0.08, 0.42) ** 1.4
        add_wrapped(crackles, int(rng.uniform(0, N)), burst * env, amp)

    # 가끔 나는 큰 popping 소리
    pops = np.zeros(N)
    for _ in range(14):
        length = int(0.16 * SR)
        tt = np.arange(length) / SR
        env = np.exp(-tt / rng.uniform(0.02, 0.045)) * np.minimum(1.0, tt / 0.001)
        pop = (
            np.sin(2 * np.pi * rng.uniform(140, 260) * tt) * 0.9
            + np.diff(rng.standard_normal(length), prepend=0.0) * 0.5
        ) * env
        add_wrapped(pops, int(rng.uniform(0, N)), pop, rng.uniform(0.12, 0.26))

    mix = bed * 0.55 + crackles * 0.55 + pops
    return normalize(mix, 0.105)


def make_white() -> np.ndarray:
    t = np.arange(N) / SR
    white = shaped_noise(lambda f: 1.0 / np.sqrt(np.maximum(f, 20.0) / 120.0 + 1.0))
    white /= np.max(np.abs(white)) + 1e-9
    tint = shaped_noise(bandpass(500, 3800, 1.1))
    tint /= np.max(np.abs(tint)) + 1e-9
    slow = 0.94 + 0.04 * np.sin(2 * np.pi * 0.125 * t) + 0.02 * np.sin(2 * np.pi * 0.5 * t + 1.0)
    mix = (white * 0.8 + tint * 0.22) * slow
    return normalize(mix, 0.085)


def make_waves() -> np.ndarray:
    t = np.arange(N) / SR
    cycles = 2.0  # 16초에 파도 2번
    swell = (0.5 - 0.5 * np.cos(2 * np.pi * cycles * t / DUR)) ** 1.8
    surf = shaped_noise(bandpass(170, 3200, 1.1))
    surf /= np.max(np.abs(surf)) + 1e-9
    foam = shaped_noise(bandpass(1100, 5600, 1.2))
    foam /= np.max(np.abs(foam)) + 1e-9
    low = shaped_noise(lowpass(170, 1.5))
    low /= np.max(np.abs(low)) + 1e-9
    mix = low * 0.2 + surf * (0.22 + 0.62 * swell) + foam * (0.05 + 0.32 * swell**2)
    return normalize(mix, 0.095)


def make_cafe() -> np.ndarray:
    t = np.arange(N) / SR
    room = shaped_noise(bandpass(120, 1300, 1.2))
    room /= np.max(np.abs(room)) + 1e-9
    murmur = shaped_noise(bandpass(230, 1500, 1.3))
    murmur /= np.max(np.abs(murmur)) + 1e-9
    voice = (
        0.55
        + 0.2 * np.sin(2 * np.pi * 0.25 * t + 0.2)
        + 0.12 * np.sin(2 * np.pi * 0.75 * t + 1.4)
        + 0.06 * np.sin(2 * np.pi * 1.75 * t + 0.7)
    )
    mix = room * 0.5 + murmur * voice * 0.85

    # 컵 부딪히는 소리
    clinks = np.zeros(N)
    for _ in range(7):
        f0 = rng.uniform(1700, 3200)
        tau = rng.uniform(0.03, 0.085)
        length = int(min(0.35, tau * 5) * SR)
        tt = np.arange(length) / SR
        env = np.exp(-tt / tau) * np.minimum(1.0, tt / 0.002)
        tone = (
            np.sin(2 * np.pi * f0 * tt)
            + 0.5 * np.sin(2 * np.pi * f0 * 1.51 * tt)
            + 0.28 * np.sin(2 * np.pi * f0 * 2.03 * tt)
        ) * env
        add_wrapped(clinks, int(rng.uniform(0, N)), tone, rng.uniform(0.025, 0.06))

    # 머신 김이 나는 듯한 부드러운 쉿소리
    hiss = np.zeros(N)
    for start_sec in (3.4, 10.8):
        dur = 1.7
        length = int(dur * SR)
        tt = np.arange(length) / SR
        n = rng.standard_normal(length)
        smooth = np.convolve(n, np.ones(8) / 8, mode="same")
        n = n - smooth * 0.8
        env = np.sin(np.pi * tt / dur) ** 1.5
        add_wrapped(hiss, int(start_sec * SR), n * env, 0.022)

    return normalize(mix + clinks + hiss, 0.075)


def write_wav(path: str, data: np.ndarray) -> None:
    pcm = np.clip(data, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm16.tobytes())


def encode(name: str, data: np.ndarray) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, f"{name}.wav")
        write_wav(wav_path, data)
        out_path = os.path.join(OUT_DIR, f"{name}.mp3")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                wav_path,
                "-codec:a",
                "libmp3lame",
                "-b:a",
                BITRATE,
                "-ac",
                "1",
                "-ar",
                str(SR),
                "-map_metadata",
                "-1",
                out_path,
            ],
            check=True,
        )
        size = os.path.getsize(out_path)
        print(f"{name}: {size / 1024:.1f} KB")


if __name__ == "__main__":
    encode("rain", make_rain())
    encode("library", make_library())
    encode("fire", make_fire())
    encode("cafe", make_cafe())
    encode("white", make_white())
    encode("waves", make_waves())
