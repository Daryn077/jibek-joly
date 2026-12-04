"""Exact DFS and two greedy baselines. All route clocks use one calendar day."""
from copy import deepcopy
from dataclasses import replace
import json
from pathlib import Path
from .models import parse, clock


def load_default_map():
    return json.loads((Path(__file__).parent / 'data/default_map.json').read_text(encoding='utf-8'))


def _visit(p, at, now, pid):
    place = p.places[pid]
    travel = 0 if at == pid else p.transitions.get((at, pid))
    if travel is None:
        return None
    arrival = now + travel
    ticket = p.required is not None and pid == p.required.place_id
    if ticket:
        start, end = p.required.start, p.required.end
        if arrival > start or start < place.opens or end > place.closes:
            return None
    else:
        start = max(arrival, place.opens)
        end = start + place.duration
    if end > place.closes or end > p.deadline:
        return None
    return dict(place_id=pid, from_id=at, departure=now, arrival=arrival, wait_minutes=start-arrival,
                start=start, end=end, transition_minutes=travel, is_ticket=ticket)


def _rank(rows):
    return (-len(rows), rows[-1]['end'] if rows else 0, tuple(r['place_id'] for r in rows))


def _exact(p, candidates):
    best = None
    required = p.required.place_id if p.required else None
    def dfs(at, now, remaining, rows, done):
        nonlocal best
        if done and (best is None or _rank(rows) < _rank(best)):
            best = rows
        if best is not None and len(rows) + len(remaining) < len(best):
            return
        for pid in remaining:
            row = _visit(p, at, now, pid)
            if row is not None:
                dfs(pid, row['end'], tuple(i for i in remaining if i != pid), rows+[row], done or pid == required)
    dfs(p.current, p.now, tuple(candidates), [], required is None)
    return best


def _greedy(p, candidates, algorithm):
    remaining = set(candidates)
    required = p.required.place_id if p.required else None
    at, now, rows = p.current, p.now, []
    if algorithm == "A" and required is None:
        # Original baseline: single alphabetical pass, no return to skipped IDs.
        for pid in sorted(remaining):
            row = _visit(p, at, now, pid)
            if row is not None:
                rows.append(row)
                at, now = pid, row["end"]
        return rows
    while remaining:
        options = []
        for pid in sorted(remaining):
            if pid == required:
                continue
            row = _visit(p, at, now, pid)
            if row is None:
                continue
            if required is not None and _visit(p, pid, row['end'], required) is None:
                continue
            options.append(row)
        if options:
            row = min(options, key=lambda r: (r['end'], r['place_id']) if algorithm == 'B' else (r['place_id'],))
        elif required is not None and required in remaining:
            row = _visit(p, at, now, required)
            if row is None:
                return None
        else:
            break
        rows.append(row)
        at, now = row['place_id'], row['end']
        remaining.remove(at)
        if at == required:
            required = None
    return None if required is not None else rows


def _earliest_arrival(p, candidates):
    """Earliest arrival at ticket via direct travel or feasible optional visits.

    Does not assume a metric graph or allow unrequested transit-only stops.
    Dijkstra over (location, visited-mask), with FIFO time windows.
    """
    from heapq import heappush, heappop
    target = p.required.place_id
    options = [x for x in candidates if x != target]
    heap = [(p.now, p.current, 0)]
    seen = {}
    best = None
    while heap:
        now, at, mask = heappop(heap)
        key = (at, mask)
        if now >= seen.get(key, float('inf')):
            continue
        seen[key] = now
        travel = 0 if at == target else p.transitions.get((at, target))
        if travel is not None:
            arrival = now + travel
            best = arrival if best is None else min(best, arrival)
        if best is not None and now >= best:
            continue
        for i, pid in enumerate(options):
            if mask & (1 << i):
                continue
            row = _visit(p, at, now, pid)
            if row:
                heappush(heap, (row['end'], pid, mask | (1 << i)))
    return best


def _ticket_failure(p, candidates):
    t = p.required
    place = p.places[t.place_id]
    arrival = _earliest_arrival(p, candidates)
    late = max(0, arrival-t.start) if arrival is not None else None
    reasons = []
    if not place.available: reasons.append('ticket_place_unavailable')
    if t.start < place.opens or t.end > place.closes: reasons.append('ticket_outside_opening_hours')
    if t.end > p.deadline: reasons.append('ticket_exceeds_deadline')
    if arrival is None: reasons.append('no_transition_to_ticket')
    elif late: reasons.append('ticket_late')
    if not reasons: reasons.append('heuristic_could_not_find_ticket_route')
    return dict(status='unreachable', reachable=False, place_id=t.place_id,
                start_time=clock(t.start), end_time=clock(t.end), earliest_arrival=clock(arrival),
                late_minutes=late, deficit_minutes=max(0,t.end-p.deadline), reasons=reasons,
                requires_skip_confirmation=True)


def _excluded(p, candidates, rows, blocked):
    selected = {r['place_id'] for r in rows}
    result = []
    for pid, place in sorted(p.places.items()):
        if pid in selected: continue
        if pid in p.visited: reason = 'already_visited'
        elif not place.available: reason = 'unavailable'
        elif pid not in candidates: reason = 'interest_mismatch'
        elif blocked: reason = 'ticket_unreachable_confirmation_required'
        elif (0 if p.current == pid else p.transitions.get((p.current,pid))) is None: reason = 'not_selected_or_no_direct_transition'
        elif _visit(p,p.current,p.now,pid) is None:
            # Explain direct infeasibility, without asserting no indirect route exists.
            travel = 0 if p.current == pid else p.transitions[p.current,pid]
            end = max(p.now+travel,place.opens)+place.duration
            reason = 'direct_visit_after_closing' if end > place.closes else 'direct_visit_exceeds_deadline' if end > p.deadline else 'not_selected_by_algorithm'
        else: reason = 'not_selected_by_algorithm'
        result.append(dict(place_id=pid, reason=reason))
    return result


def _public_row(row, p):
    return dict(place_id=row['place_id'], name=p.places[row['place_id']].name, from_id=row['from_id'],
                departure_time=clock(row['departure']), arrival_time=clock(row['arrival']),
                start_time=clock(row['start']), end_time=clock(row['end']),
                wait_minutes=row['wait_minutes'], transition_minutes=row['transition_minutes'],
                visit_minutes=row['end']-row['start'], is_ticket=row['is_ticket'])


def plan_route(request, algorithm='C', *, state=None):
    """Return JSON-ready result. Pending unreachable ticket blocks continuation."""
    if algorithm not in ('A','B','C'):
        raise ValueError('Algorithm must be A, B or C')
    try:
        p = parse(request,state)
    except (KeyError, TypeError, AttributeError) as exc:
        raise ValueError(f'Malformed route input: {exc}') from exc
    candidates = sorted(pid for pid, place in p.places.items() if p.eligible(place))
    rows = _exact(p,candidates) if algorithm == 'C' else _greedy(p,candidates,algorithm)
    blocked = rows is None
    rows = rows or []
    ticket_row = next((r for r in rows if r['is_ticket']), None)
    if blocked:
        ticket = _ticket_failure(p,candidates)
    elif p.required:
        ticket = dict(status='scheduled', reachable=True, place_id=p.required.place_id,
                      start_time=clock(p.required.start), end_time=clock(p.required.end),
                      arrival_time=clock(ticket_row['arrival']), late_minutes=0, deficit_minutes=0,
                      reasons=[], requires_skip_confirmation=False)
    else:
        ticket = dict(status=p.ticket_status, reachable=None if p.ticket_status in ('none','skipped') else True,
                      place_id=p.ticket.place_id if p.ticket else None, late_minutes=None, deficit_minutes=0,
                      reasons=[], requires_skip_confirmation=False)
    end = rows[-1]['end'] if rows else p.now
    # Full-route deficit: compare with the best schedule when only the original
    # budget is relaxed (opening hours and fixed session remain unchanged).
    full = None
    if algorithm == 'C' and not blocked and len(rows) < len(candidates):
        unrestricted = _exact(replace(p, deadline=1440), candidates)
        if unrestricted and len(unrestricted) > len(rows):
            full = dict(route=[r['place_id'] for r in unrestricted], end_time=clock(unrestricted[-1]['end']),
                        extra_minutes=max(0,unrestricted[-1]['end']-p.deadline), visit_count=len(unrestricted))
    status = 'ticket_unreachable' if blocked else 'deadline_passed' if p.now > p.deadline else 'ok' if rows else 'no_feasible_visits'
    return dict(algorithm=algorithm, status=status, route=[r['place_id'] for r in rows],
                visits=[_public_row(r,p) for r in rows], visit_count=len(rows),
                start_time=clock(p.start), actual_time=clock(p.now), deadline=clock(p.deadline),
                end_time=clock(end), total_minutes=end-p.now, elapsed_total_minutes=end-p.start,
                remaining_minutes=max(0,p.deadline-end), wait_minutes=sum(r['wait_minutes'] for r in rows),
                transition_minutes=sum(r['transition_minutes'] for r in rows),
                visit_minutes=sum(r['end']-r['start'] for r in rows),
                current_place_id=p.current, visited_ids=list(p.visited),
                excluded_places=_excluded(p,candidates,rows,blocked), ticket=ticket,
                late_minutes=ticket['late_minutes'], full_route=full,
                deficit_minutes=max(ticket['deficit_minutes'],max(0,p.now-p.deadline),full['extra_minutes'] if full else 0))


def replan_route(request, state, *, place_updates=None, transition_updates=None, skip_ticket=False, algorithm='C'):
    """Pure recomputation; request and state are not mutated. Backend persists state.

    Updates: {place_id: {open_time, close_time, duration_minutes, available}},
    directed transition records. Only explicit skip_ticket=True permits skipping.
    """
    req = deepcopy(request)
    st = deepcopy(state)
    if type(skip_ticket) is not bool:
        raise ValueError('skip_ticket must be boolean')
    try:
        original = parse(req,st)
        for pid, changes in (place_updates or {}).items():
            if pid not in original.places or not set(changes) <= {'open_time','close_time','duration_minutes','available'}:
                raise ValueError(f'Invalid place update: {pid}')
            next(p for p in req['places'] if p['id']==pid).update(changes)
        if transition_updates:
            existing = {(t['from_id'],t['to_id']): t for t in req['transitions']}
            keys = set()
            for t in transition_updates:
                key = (t['from_id'],t['to_id'])
                if key in keys: raise ValueError('Duplicate transition update')
                keys.add(key)
                existing[key] = dict(t)
            req['transitions'] = list(existing.values())
        if skip_ticket:
            if original.ticket_status != 'pending':
                raise ValueError('Only a pending ticket can be skipped')
            st['ticket_status'] = 'skipped'
        st['deadline'] = clock(original.deadline)
        result = plan_route(req,algorithm,state=st)
    except (KeyError,TypeError,AttributeError) as exc:
        raise ValueError(f'Malformed replan input: {exc}') from exc
    return dict(result=result, request=req, state={**st, 'ticket_status':st.get('ticket_status',original.ticket_status)})
