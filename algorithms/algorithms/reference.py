"""Independent exhaustive permutation oracle; imports no production planner/model code.

Intended for small experimental maps, not the live UI.
"""
from itertools import permutations


def _minutes(v):
    if type(v) is int:
        return v
    h,m = v.split(':')
    return int(h)*60+int(m)


def _clock(n):
    return '%02d:%02d' % divmod(n,60)


def reference(request, state=None):
    state = state or {}
    places = {x['id']:x for x in request['places']}
    edges = {(x['from_id'],x['to_id']):x['minutes'] for x in request['transitions']}
    aliases = {'музыка':'music','ремёсла':'crafts','ремесла':'crafts','история':'history','все':'all','барлығы':'all'}
    def norm(x): return aliases.get(x.strip().casefold(),x.strip().casefold())
    interests=request.get('interests',request.get('interest','all'))
    interests={norm(x) for x in ([interests] if isinstance(interests,str) else interests)}
    start=_minutes(request['start_time'])
    deadline=start+request['budget_minutes']
    now=_minutes(state.get('actual_time',start))
    origin=state.get('current_place_id','S')
    history=set(state.get('visited_ids',[]))
    ticket=request.get('ticket') if state.get('ticket_status','pending')=='pending' else None
    target=ticket['place_id'] if ticket else None
    eligible=[]
    for pid,place in places.items():
        tags={norm(x) for x in place.get('tags',[place.get('category','')])}
        if pid not in history and place.get('available',True) and (pid==target or 'all' in interests or tags & interests):
            eligible.append(pid)
    best=None
    earliest=None
    for n in range(len(eligible)+1):
        for route in permutations(eligible,n):
            time,at,waiting,travel_total=now,origin,0,0
            schedule=[]
            for pid in route:
                travel=0 if at==pid else edges.get((at,pid))
                if travel is None: break
                arrival=time+travel
                p=places[pid]
                op,cl=_minutes(p['open_time']),_minutes(p['close_time'])
                if pid==target:
                    begin,end=_minutes(ticket['start_time']),_minutes(ticket['end_time'])
                    if arrival>begin or begin<op: break
                else:
                    begin=max(arrival,op)
                    end=begin+p['duration_minutes']
                if end>cl or end>deadline: break
                schedule.append((pid,at,time,arrival,begin,end,begin-arrival,travel))
                waiting+=begin-arrival
                travel_total+=travel
                time,at=end,pid
            else:
                if ticket and target not in route:
                    leg=0 if at==target else edges.get((at,target))
                    if leg is not None:
                        a=time+leg
                        earliest=a if earliest is None else min(earliest,a)
                    continue
                rank=(-n,time,route)
                if best is None or rank<best[0]:
                    best=(rank,waiting,travel_total,schedule)
    if best is None:
        return dict(route=[],end_time=_clock(now),visit_count=0,wait_minutes=0,transition_minutes=0,ticket_reachable=False,
                    earliest_arrival=_clock(earliest) if earliest is not None else None,
                    late_minutes=max(0,earliest-_minutes(ticket['start_time'])) if earliest is not None else None,visits=[])
    (neg_n,end,route),waiting,travel,schedule=best
    visits=[dict(place_id=p,from_id=a,departure_time=_clock(d),arrival_time=_clock(r),start_time=_clock(s),end_time=_clock(e),wait_minutes=w,transition_minutes=t,visit_minutes=e-s,is_ticket=p==target) for p,a,d,r,s,e,w,t in schedule]
    return dict(route=list(route),end_time=_clock(end),visit_count=-neg_n,wait_minutes=waiting,transition_minutes=travel,
                ticket_reachable=True if ticket else True if state.get('ticket_status')=='completed' else None,
                earliest_arrival=None,late_minutes=0 if ticket else None,visits=visits)


def matches(result, expected):
    keys=('route','end_time','visit_count','wait_minutes','transition_minutes','late_minutes')
    if not all(result[k]==expected[k] for k in keys) or result['ticket']['reachable']!=expected['ticket_reachable']:
        return False
    if not expected['ticket_reachable'] and result['ticket']['reachable'] is False:
        if result['ticket'].get('earliest_arrival')!=expected['earliest_arrival']: return False
    return len(result['visits'])==len(expected['visits']) and all(all(got[k]==v for k,v in exp.items()) for got,exp in zip(result['visits'],expected['visits']))

if __name__=='__main__':
    import argparse,json
    from pathlib import Path
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('request',type=Path)
    parser.add_argument('--state',type=Path)
    args=parser.parse_args()
    print(json.dumps(reference(json.loads(args.request.read_text(encoding='utf-8')),json.loads(args.state.read_text(encoding='utf-8')) if args.state else None),ensure_ascii=False,indent=2))
