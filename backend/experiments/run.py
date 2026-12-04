import copy,csv,json,time
from pathlib import Path
from backend.app.models import PlanRequest
from backend.app.optimizer import plan
from backend.experiments.reference import reference
from backend.experiments.heuristics import heuristic
ROOT=Path(__file__).parent

def run():
    rows=[]; refs=[]; inputs=[]
    for file in sorted((ROOT/'datasets').glob('*.json')):
        d=json.loads(file.read_text(encoding='utf-8'))
        for variation in ('original','transition_plus_5','ticket_minus_5'):
            raw=copy.deepcopy(d['input']); src,dst=d['change_edge']
            if variation=='transition_plus_5':raw['transitions'][src][dst]+=5
            if variation=='ticket_minus_5':raw['ticket']['start']-=5;raw['ticket']['end']-=5
            sid=f"{d['name']}/{variation}"; q=PlanRequest.model_validate(raw);ref=reference(q)
            refs.append(dict(scenario=sid,**ref));inputs.append(dict(scenario=sid,input=raw))
            for mode in 'ABC':
                start=time.perf_counter()
                if mode=='C':
                    p=plan(q);actual=dict(reachable=p['ticket_reachable'],ids=p['route_ids'],visits=p['additional_visits'],finish=p['finish'],waiting=p['waiting_minutes'],earliest=p['earliest_ticket_arrival'])
                else:actual=heuristic(q,mode)
                ms=round((time.perf_counter()-start)*1000,4)
                correct=actual['reachable']==ref['reachable']; optimal=bool(ref['reachable'] and actual['reachable'] and (actual['visits'],actual['finish'],actual['ids'])==(ref['visits'],ref['finish'],ref['ids']))
                rows.append(dict(scenario=sid,mode=mode,expected_reachable=ref['reachable'],actual_reachable=actual['reachable'],expected_route=' → '.join(ref['ids']),actual_route=' → '.join(actual['ids']),expected_visits=ref['visits'],actual_visits=actual['visits'],expected_finish=ref['finish'],actual_finish=actual['finish'],waiting=actual['waiting'],reachability_correct=correct,optimal=optimal,earliest_arrival=actual['earliest'] if not actual['reachable'] else None,delay=max(0,actual['earliest']-q.ticket.start) if not actual['reachable'] and actual['earliest'] is not None else None,runtime_ms=ms))
    summary=[dict(mode=m,reachability_correct=sum(r['reachability_correct'] for r in rows if r['mode']==m),optimal=sum(r['optimal'] for r in rows if r['mode']==m),feasible=sum(r['reachable'] for r in refs),total=len(refs)) for m in 'ABC']
    # Earlier control comparison without ticket, including exact closing boundary.
    raw=json.loads((ROOT.parent/'data/basic.json').read_text(encoding='utf-8'));controls=[]
    for name,budget,start in [('basic60',60,600),('basic40',40,600),('late',60,635),('exact_close',60,620)]:
        d=copy.deepcopy(raw);d.update(budget=budget,start=start);q=PlanRequest.model_validate(d);r=plan(q);a=heuristic(q,'A')
        controls.append(dict(scenario=name,A=a,C=dict(ids=r['route_ids'],visits=r['additional_visits'],finish=r['finish'],waiting=r['waiting_minutes']),reference=reference(q)))
    # Ticket controls plus actual exit, using the public API for realistic state transitions.
    from fastapi.testclient import TestClient
    from backend.app.main import app
    client=TestClient(app);base=json.loads((ROOT.parent/'data/ticket.json').read_text(encoding='utf-8'));ticket_controls=[]
    for b in (90,95):
        d=copy.deepcopy(base);d['budget']=b;ticket_controls.append(dict(scenario=f'ticket{b}',input=d,result=plan(PlanRequest.model_validate(d))))
    d=copy.deepcopy(base);d['budget']=95
    response=client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='C',actual_end=626));response.raise_for_status();late=response.json();response=client.post('/api/routes/without-ticket',json=late['plan']);response.raise_for_status()
    ticket_controls.append(dict(scenario='late_ticket',input=d,late=late,after_consent=response.json()))
    out=ROOT/'results';out.mkdir(exist_ok=True)
    for name,obj in [('inputs',inputs),('reference',refs),('report',dict(summary=summary,rows=rows,controls=controls,ticket_controls=ticket_controls))]: (out/f'{name}.json').write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
    with (out/'comparison.csv').open('w',encoding='utf-8-sig',newline='') as f:w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
    print(json.dumps(summary,ensure_ascii=False));return summary,rows
if __name__=='__main__':run()
