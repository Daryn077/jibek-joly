"""Validation and normalized, integer-minute domain objects. No web dependencies."""
from dataclasses import dataclass
import re


def minute(value):
    if isinstance(value, bool):
        raise ValueError('Time must be HH:MM or integer minutes')
    if isinstance(value, int) and 0 <= value <= 1440:
        return value
    if isinstance(value, str) and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d|24:00', value):
        h, m = map(int, value.split(':'))
        return h * 60 + m
    raise ValueError(f'Invalid time: {value!r}')


def clock(value):
    return f'{value // 60:02d}:{value % 60:02d}' if value is not None else None


def natural(value, name, positive=False):
    if type(value) is not int or value < int(positive):
        raise ValueError(f'{name} must be an integer >= {int(positive)}')
    return value


def boolean(value, name):
    if type(value) is not bool:
        raise ValueError(f'{name} must be boolean')
    return value


def tag(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('Interest tags must be non-empty strings')
    value = value.strip().casefold()
    return {'музыка': 'music', 'ремёсла': 'crafts', 'ремесла': 'crafts', 'история': 'history', 'музыка ': 'music', 'барлығы': 'all', 'все': 'all'}.get(value, value)


@dataclass(frozen=True)
class Place:
    id: str
    name: str
    tags: frozenset
    opens: int
    closes: int
    duration: int
    available: bool


@dataclass(frozen=True)
class Ticket:
    place_id: str
    start: int
    end: int


@dataclass(frozen=True)
class Problem:
    places: dict
    transitions: dict
    interests: frozenset
    start: int
    deadline: int
    now: int
    current: str
    visited: tuple
    ticket: Ticket | None
    ticket_status: str

    @property
    def required(self):
        return self.ticket if self.ticket_status == 'pending' else None

    def eligible(self, p):
        return p.id not in self.visited and p.available and (
            (self.required is not None and p.id == self.required.place_id) or
            ('all' in self.interests or bool(p.tags & self.interests)))


def parse(request, state=None):
    state = {} if state is None else state
    if not isinstance(request, dict) or not isinstance(state, dict):
        raise ValueError('Request and state must be objects')
    places = {}
    raw_places = request['places']
    if not isinstance(raw_places, list):
        raise ValueError('places must be an array')
    for item in raw_places:
        pid = item['id']
        if not isinstance(pid, str) or not pid.strip() or pid == 'S' or pid in places:
            raise ValueError(f'Invalid or duplicate place ID: {pid!r}')
        opens, closes = minute(item['open_time']), minute(item['close_time'])
        if opens >= closes:
            raise ValueError(f'Invalid opening hours for {pid}')
        tags = item.get('tags', [item.get('category', '')])
        if not isinstance(tags, list):
            raise ValueError('tags must be an array')
        places[pid] = Place(pid, item.get('name', pid), frozenset(map(tag, tags)), opens, closes,
                            natural(item['duration_minutes'], 'duration_minutes', True), boolean(item.get('available', True), 'available'))
    ids = set(places) | {'S'}
    transitions = {}
    for item in request['transitions']:
        a, b = item['from_id'], item['to_id']
        if a not in ids or b not in ids or a == b or (a, b) in transitions:
            raise ValueError(f'Invalid or duplicate directed transition: {a}->{b}')
        transitions[a, b] = natural(item['minutes'], 'transition minutes')
    raw = request.get('interests', request.get('interest', 'all'))
    if isinstance(raw, str):
        raw = [raw]
    if not isinstance(raw, list):
        raise ValueError('interests must be a string or array')
    interests = frozenset(map(tag, raw))
    start = minute(request['start_time'])
    deadline = start + natural(request['budget_minutes'], 'budget_minutes')
    if deadline > 1440:
        raise ValueError('Routes must finish within the same calendar day')
    if 'deadline' in state and minute(state['deadline']) != deadline:
        raise ValueError('Original deadline cannot change')
    now = minute(state.get('actual_time', start))
    if now < start:
        raise ValueError('Actual time cannot precede trip start')
    current = state.get('current_place_id', 'S')
    if current not in ids:
        raise ValueError('Unknown current location')
    visited_raw = state.get('visited_ids', [])
    if not isinstance(visited_raw, list):
        raise ValueError('visited_ids must be an array')
    visited = tuple(visited_raw)
    if len(visited) != len(set(visited)) or not set(visited) <= set(places):
        raise ValueError('Unknown or duplicate visited IDs')
    ticket = None
    if request.get('ticket') is not None:
        t = request['ticket']
        ticket = Ticket(t['place_id'], minute(t['start_time']), minute(t['end_time']))
        if ticket.place_id not in places or ticket.start >= ticket.end:
            raise ValueError('Invalid ticket place or interval')
    status = state.get('ticket_status', 'pending' if ticket else 'none')
    if status not in ({'pending', 'completed', 'skipped'} if ticket else {'none'}):
        raise ValueError('Invalid ticket status')
    if ticket and ((status == 'completed' and ticket.place_id not in visited) or (status == 'pending' and ticket.place_id in visited)):
        raise ValueError('Ticket status conflicts with visited history')
    return Problem(places, transitions, interests, start, deadline, now, current, visited, ticket, status)
