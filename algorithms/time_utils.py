"""Время в JIBEK Joly.

Внутри движка всё время — целое число минут от начала суток (0..1440).
В API и интерфейсе — строка "HH:MM".
"""

from __future__ import annotations

import re

HHMM_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"
_HHMM_RE = re.compile(HHMM_PATTERN)

MINUTES_PER_DAY = 24 * 60


def parse_hhmm(value: str) -> int:
    """'10:35' -> 635. Бросает ValueError при неверном формате."""
    if not isinstance(value, str) or not _HHMM_RE.match(value):
        raise ValueError(f"Некорректное время {value!r}: ожидается формат HH:MM (00:00–23:59)")
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def format_hhmm(minutes: int) -> str:
    """635 -> '10:35'. Допускается 1440 -> '24:00' (дедлайн ровно в полночь)."""
    if isinstance(minutes, bool) or not isinstance(minutes, int):
        raise TypeError(f"Ожидается целое число минут, получено {minutes!r}")
    if minutes < 0 or minutes > MINUTES_PER_DAY:
        raise ValueError(f"Время {minutes} мин. вне диапазона 0..{MINUTES_PER_DAY}")
    return f"{minutes // 60:02d}:{minutes % 60:02d}"
