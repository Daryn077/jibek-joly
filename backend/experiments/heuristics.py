from backend.app.optimizer import context,visit

def heuristic(q, mode):
    loc,t,remaining,pending=context(q); stops=[]; deadline=q.start+q.budget
    target=next((p for p in q.places if q.ticket and p.id==q.ticket.place_id),None)
    earliest=q.start+q.transitions['S'][target.id] if target else None
    # A advances through IDs once, never revisits skipped objects; B re-evaluates all remaining.
    while remaining:
        choices=[]
        for p in sorted(remaining,key=lambda p:p.id):
            if pending and p.id==target.id:continue
            s=visit(q,p,loc,t,deadline,pending)
            if s and pending and not visit(q,target,p.id,s.end,deadline,True):s=None
            if s:choices.append(s)
            elif mode=='A' and not pending: # no return to skipped ID
                pass
        if choices:
            s=min(choices,key=lambda s:(s.place_id,) if mode=='A' else (s.end,s.place_id))
            if mode=='A':remaining=[p for p in remaining if p.id>s.place_id or (pending and p.id==target.id)]
            else:remaining=[p for p in remaining if p.id!=s.place_id]
            stops.append(s);loc=s.place_id;t=s.end
            continue
        if pending:
            s=visit(q,target,loc,t,deadline,True) if target and target.available else None
            if not s:return dict(reachable=False,ids=[],visits=0,finish=q.start,waiting=0,earliest=earliest)
            stops.append(s);loc=s.place_id;t=s.end;pending=False
            # restart ID scan after ticket, retaining unvisited candidates, including those skipped before ticket
            visited={s.place_id for s in stops}
            remaining=[p for p in context(q)[2] if p.id not in visited]
            continue
        break
    if pending:return dict(reachable=False,ids=[],visits=0,finish=q.start,waiting=0,earliest=earliest)
    return dict(reachable=True,ids=[s.place_id for s in stops],visits=sum(s.kind=='visit' for s in stops),finish=t,waiting=sum(s.wait for s in stops),earliest=earliest)
