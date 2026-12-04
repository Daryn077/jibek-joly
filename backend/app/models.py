from typing import Annotated, Literal
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict

Minute = Annotated[int, Field(strict=True, ge=0, le=1439)]
Positive = Annotated[int, Field(strict=True, gt=0, le=1440)]

def clock(v: int) -> str:
    return f'{v//60:02d}:{v%60:02d}'

class Model(BaseModel):
    model_config = ConfigDict(extra='forbid')

class Place(Model):
    id: str = Field(min_length=1, max_length=12, pattern=r'^[A-Z0-9]+$')
    name: str = Field(min_length=1, max_length=100)
    tags: list[str] = Field(min_length=1)
    opening: Minute
    closing: Minute
    duration: Positive
    available: bool = True
    description: str = ''
    @model_validator(mode='after')
    def valid(self):
        if self.opening >= self.closing: raise ValueError('Время открытия должно быть раньше закрытия')
        if self.id == 'S': raise ValueError('S зарезервирован для старта')
        return self

class Ticket(Model):
    place_id: str
    start: Minute
    end: Minute
    @model_validator(mode='after')
    def valid(self):
        if self.start >= self.end: raise ValueError('Начало сеанса должно быть раньше окончания')
        return self

class Stop(Model):
    place_id: str
    travel: Positive
    arrival: Minute
    wait: int = Field(ge=0)
    start: Minute
    end: Minute
    kind: Literal['visit','ticket'] = 'visit'
    actual_end: Minute | None = None
    @model_validator(mode='after')
    def valid(self):
        if not self.arrival <= self.start < self.end or self.wait != self.start-self.arrival:
            raise ValueError('Некорректная хронология визита')
        if self.actual_end is not None and self.actual_end < self.start:
            raise ValueError('Фактический выход раньше начала визита')
        if self.kind == 'ticket' and self.actual_end is not None and self.actual_end < self.end:
            raise ValueError('Сеанс необходимо посетить до конца')
        return self

class PlanRequest(Model):
    places: list[Place] = Field(min_length=1,max_length=8)
    transitions: dict[str,dict[str,Positive]]
    start: Minute
    budget: Positive
    interest: str = Field(min_length=1,max_length=50)
    ticket: Ticket | None = None
    history: list[Stop] = Field(default_factory=list,max_length=8)
    ticket_waived: bool = False
    @model_validator(mode='after')
    def valid(self):
        ids = {p.id for p in self.places}
        if len(ids)!=len(self.places): raise ValueError('Повтор ID площадки')
        if self.start+self.budget>1439: raise ValueError('Прогулка должна закончиться в пределах суток')
        if set(self.transitions)!=(ids|{'S'}): raise ValueError('Матрица переходов: неверные строки')
        for src, dest in self.transitions.items():
            if set(dest)!=ids-{src}: raise ValueError(f'Матрица переходов: неверные направления из {src}')
        if self.ticket and self.ticket.place_id not in ids: raise ValueError('Площадка билета отсутствует')
        if self.ticket_waived and not self.ticket: raise ValueError('Нет билета для отмены')
        seen=set(); t=self.start
        for stop in self.history:
            if stop.place_id not in ids or stop.place_id in seen or stop.actual_end is None or stop.arrival!=t+stop.travel:
                raise ValueError('Некорректная история посещений')
            if stop.kind=='ticket' and (not self.ticket or stop.place_id!=self.ticket.place_id or stop.start!=self.ticket.start or stop.end!=self.ticket.end):
                raise ValueError('Нельзя изменить уже посещённый сеанс')
            seen.add(stop.place_id); t=stop.actual_end
        return self

class CompleteRequest(Model):
    plan: PlanRequest
    place_id: str
    actual_end: Minute
