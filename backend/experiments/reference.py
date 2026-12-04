"""Independent enumeration: deliberately does not import optimizer."""
from itertools import permutations

def reference(q):
    ps={p.id:p for p in q.places}; ticket=q.ticket; deadline=q.start+q.budget
    eligible=[p.id for p in q.places if p.available and (p.id==ticket.place_id if ticket and p.id==ticket.place_id else q.interest in p.tags)]
    best=None; earliest=None
    for size in range(len(eligible)+1):
        for order in permutations(eligible,size):
            t=q.start; prev='S'; waits=0; n=0; valid=True; has=False
            for ident in order:
                p=ps[ident]; a=t+q.transitions[prev][ident]
                if ticket and ident==ticket.place_id:
                    earliest=a if earliest is None else min(earliest,a)
                    begin,end=ticket.start,ticket.end; has=True
                    if a>begin or begin<p.opening or end>p.closing: valid=False;break
                else:
                    begin=max(a,p.opening);end=begin+p.duration;n+=1
                    if end>p.closing:valid=False;break
                if end>deadline:valid=False;break
                waits+=begin-a;t=end;prev=ident
            if not valid or (ticket and not has):continue
            key=(-n,t,order)
            if best is None or key<best[0]:best=(key,waits)
    if ticket and earliest is None:earliest=q.start+q.transitions['S'][ticket.place_id]
    if best is None:return dict(reachable=False,ids=[],visits=0,finish=q.start,waiting=0,earliest=earliest)
    key,waits=best
    return dict(reachable=True,ids=list(key[2]),visits=-key[0],finish=key[1],waiting=waits,earliest=earliest)
