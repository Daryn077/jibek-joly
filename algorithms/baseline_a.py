"""Алгоритм A — ID Order (базовый, для эксперимента; в UI не используется).

TODO (участник №3):
* перебирает подходящие площадки в алфавитном порядке ID без возврата к пропущенным;
* при наличии билета: берёт площадку, только если после неё пользователь
  успевает напрямую на сеанс; если до билета подходящих нет — идёт на сеанс,
  если он достижим.
"""

from __future__ import annotations

from .models import RouteRequest, RouteResult


def plan_baseline_a(request: RouteRequest) -> RouteResult:
    raise NotImplementedError("TODO участник №3: алгоритм A (ID Order) ещё не реализован")
