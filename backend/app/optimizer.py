from .models import PlanRequest, Place, Stop, clock

def context(q):
    current=q.history[-1].place_id if q.history else 'S'
    now=q.history[-1].actual_end if q.history else q.start
    seen={s.place_id for s in q.history}
    pending=bool(q.ticket and not q.ticket_waived and not any(s.kind=='ticket' for s in q.history))
    candidates=[p for p in q.places if p.id not in seen and p.available and ((q.ticket and p.id==q.ticket.place_id and pending) or (q.interest in p.tags and (not q.ticket or p.id!=q.ticket.place_id)))]
    return current,now,candidates,pending

def visit(q,p,src,now,deadline,pending):
    travel=q.transitions[src][p.id]; arrival=now+travel
    is_ticket=bool(pending and q.ticket and p.id==q.ticket.place_id)
    if is_ticket:
        start,end=q.ticket.start,q.ticket.end
        if arrival>start or start<p.opening or end>p.closing: return None
    else:
        start=max(arrival,p.opening); end=start+p.duration
        if end>p.closing: return None
    if end>deadline: return None
    return Stop(place_id=p.id,travel=travel,arrival=arrival,wait=start-arrival,start=start,end=end,kind='ticket' if is_ticket else 'visit')

def score(stops, now):
    return (-sum(s.kind=='visit' for s in stops),stops[-1].end if stops else now,tuple(s.place_id for s in stops))

def search(q, deadline=None):
    src,now,candidates,pending=context(q)
    deadline=q.start+q.budget if deadline is None else deadline
    best=None; earliest=None
    target=q.ticket.place_id if pending else None
    def dfs(loc,t,remaining,path,need):
        nonlocal best,earliest
        if need:
            # Record achievable arrivals even if the fixed session cannot be attended.
            if loc!=target:
                a=t+q.transitions[loc][target]
                earliest=a if earliest is None else min(earliest,a)
        elif best is None or score(path,now)<score(best,now):
            best=path[:]
        for p in remaining:
            s=visit(q,p,loc,t,deadline,need)
            if s is not None:
                dfs(p.id,s.end,[x for x in remaining if x.id!=p.id],path+[s],need and s.kind!='ticket')
    dfs(src,now,candidates,[],pending)
    return best,earliest

def explain(q,p,stops,src,now,pending):
    if not p.available: return 'Площадка недоступна.'
    if q.ticket and p.id==q.ticket.place_id:
        if q.ticket_waived: return 'Билет отменён по согласию гостя.'
        return 'Обязательный сеанс недостижим при текущих условиях.'
    if q.interest not in p.tags: return 'Не соответствует выбранному интересу.'
    loc=stops[-1].place_id if stops else src; t=stops[-1].end if stops else now
    arrival=t+q.transitions[loc][p.id]; start=max(arrival,p.opening); end=start+p.duration
    reasons=[]
    if end>p.closing: reasons.append(f'при добавлении в конец выход {clock(end)} позже закрытия {clock(p.closing)}')
    if end>q.start+q.budget: reasons.append(f'при добавлении в конец не хватает {end-q.start-q.budget} мин (выход {clock(end)})')
    if reasons: return '; '.join(reasons)+'. Другие порядки проверены оптимизатором.'
    return 'Не входит в оптимальный порядок с учётом обязательного сеанса и временных ограничений.'

def plan(q: PlanRequest):
    src,now,candidates,pending=context(q); deadline=q.start+q.budget
    stops,earliest=search(q)
    status='ok'; message='Оптимальный маршрут рассчитан.'
    if stops is None:
        stops=[]; status='ticket_unreachable'; message='Обязательный сеанс недостижим. Продолжение без билета требует согласия.'
    elif now>deadline: status='budget_exceeded'; message=f'Исходный лимит превышен на {now-deadline} мин. Новых визитов нет.'
    elif not stops: status='empty'; message='Нет новых подходящих посещений в оставшееся время.'
    full_deficit=None; extended_ids=None
    if pending and status=='ok':
        extended,_=search(q,1439)
        if extended and score(extended,now)[0]<score(stops,now)[0]:
            full_deficit=extended[-1].end-deadline; extended_ids=[s.place_id for s in extended]
    finish=stops[-1].end if stops else now
    visited={s.place_id for s in q.history+stops}
    ticket_reason=None
    if pending and status=='ticket_unreachable':
        p=next(x for x in q.places if x.id==q.ticket.place_id)
        if not p.available: ticket_reason='Площадка сеанса недоступна.'
        elif q.ticket.start<p.opening or q.ticket.end>p.closing: ticket_reason='Сеанс не помещается в часы работы площадки.'
        elif q.ticket.place_id in {s.place_id for s in q.history}: ticket_reason='Площадка уже посещена.'
        elif earliest is not None and earliest>q.ticket.start: ticket_reason=f'Самое раннее прибытие {clock(earliest)}; опоздание {earliest-q.ticket.start} мин.'
        elif q.ticket.end>deadline: ticket_reason=f'Сеанс заканчивается на {q.ticket.end-deadline} мин позже лимита.'
        else: ticket_reason='Невозможно выполнить все ограничения сеанса.'
    return dict(status=status,message=message,stops=[s.model_dump() for s in stops],history=[s.model_dump() for s in q.history],route_ids=[s.place_id for s in stops],deadline=deadline,finish=finish,total_minutes=finish-q.start,remaining_minutes=deadline-finish,additional_visits=sum(s.kind=='visit' for s in q.history+stops),waiting_minutes=sum(s.wait for s in q.history+stops),travel_minutes=sum(s.travel for s in q.history+stops),ticket_reachable=status!='ticket_unreachable' if pending else None,ticket_reason=ticket_reason,earliest_ticket_arrival=earliest if pending else None,delay_minutes=max(0,earliest-q.ticket.start) if pending and earliest is not None else None,extra_budget_needed=full_deficit,extended_route=extended_ids,excluded=[{'place_id':p.id,'reason':explain(q,p,stops,src,now,pending)} for p in q.places if p.id not in visited])
