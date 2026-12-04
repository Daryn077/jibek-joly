"""Generate 4 synthetic maps, 12 scenarios, 36 real measured runs."""
import csv
from copy import deepcopy
import json
from pathlib import Path
from time import perf_counter_ns
from .planner import plan_route, load_default_map, replan_route
from .reference import reference, matches

ROOT=Path(__file__).parent


def save(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def place(pid,name,op,cl,d,tag='music'):
    return dict(id=pid,name=name,category=tag,tags=[tag],open_time=op,close_time=cl,duration_minutes=d,available=True)


def maps():
    # Synthetic data, not organizer-provided maps. Costs are directed.
    specs=[
      ('map1_wait', 'Ожидание открытия', [place('A','Домбра','10:32','12:00',10),place('B','Кюй','10:00','10:35',15),place('C','Архив','10:00','10:45',10),place('D','Орнамент','10:00','12:00',15,'crafts'),place('E','Концерт','10:00','12:00',15,'event')], 'E','10:50','11:05',70,('S','B'),{('S','B'):5,('B','C'):5,('C','A'):5,('A','E'):5}),
      ('map2_boundary', 'Окончание ровно при закрытии', [place('A','Галерея','10:00','10:20',15),place('B','Музыка','10:00','11:00',10),place('C','Архив','10:30','11:40',10),place('D','Ремесло','10:00','12:00',15,'crafts'),place('E','Сеанс','10:00','12:00',15,'event'),place('F','Фольклор','10:00','11:30',10)], 'E','10:50','11:05',85,('S','A'),{('S','A'):5,('A','B'):5,('B','C'):4,('C','E'):4,('E','F'):5}),
      ('map3_greedy_trap','Выбор перед сеансом / ловушка жадного', [place('A','Мини-концерт','10:00','11:00',5),place('B','Музей музыки','10:00','10:25',15),place('C','Кюй','10:00','10:45',10),place('D','Фотозал','10:00','12:00',10,'history'),place('E','Сеанс','10:00','12:00',10,'event'),place('F','Орнамент','10:00','12:00',10,'crafts')], 'E','10:45','10:55',60,('B','C'),{('S','A'):2,('S','B'):5,('S','C'):10,('A','B'):20,('A','C'):30,('A','E'):5,('B','C'):2,('B','A'):20,('B','E'):5,('C','A'):2,('C','E'):3}),
      ('map4_unreachable','Недостижимый обязательный сеанс', [place('A','Архив','10:00','11:30',10),place('B','Домбра','10:00','11:00',15),place('C','Кюй','10:00','11:00',10),place('D','Фото','10:00','12:00',15,'history'),place('E','Мастер-класс','10:00','12:00',15,'event'),place('F','Ремесло','10:00','12:00',10,'crafts'),place('G','Музей','10:00','12:00',15,'history')], 'E','10:10','10:25',90,('S','E'),{('S','E'):15})
    ]
    for name,title,ps,t,ts,te,budget,changed,overrides in specs:
        ids=[p['id'] for p in ps]
        # deterministic asymmetric defaults; every edge is explicit
        edges=[dict(from_id=a,to_id=b,minutes=overrides.get((a,b),8+(i*3+j*2)%5)) for i,a in enumerate(['S']+ids) for j,b in enumerate(ids) if a!=b]
        yield dict(id=name,title=title,changed_transition=list(changed),request=dict(places=ps,transitions=edges,start_time='10:00',budget_minutes=budget,interests=['music'],ticket=dict(place_id=t,start_time=ts,end_time=te)))


def earlier(v):
    h,m=map(int,v.split(':')); return '%02d:%02d'%divmod(h*60+m-5,60)


def scenarios(map_data):
    for kind in ('original','transition_plus_5','ticket_minus_5'):
        q=deepcopy(map_data['request'])
        if kind=='transition_plus_5':
            a,b=map_data['changed_transition']
            next(e for e in q['transitions'] if e['from_id']==a and e['to_id']==b)['minutes']+=5
        if kind=='ticket_minus_5':
            for k in ('start_time','end_time'): q['ticket'][k]=earlier(q['ticket'][k])
        yield map_data['id']+'__'+kind,q


def baseline_cases():
    q=dict(**load_default_map(),start_time='10:00',budget_minutes=60,interests=['music'])
    for budget in (60,40):
        r=deepcopy(q); r['budget_minutes']=budget; yield f'base_{budget}',r,None
    r=deepcopy(q); r['start_time']='10:35'; yield 'late_start',r,None
    for actual in ('10:29','10:31'):
        yield 'exit_C_'+actual,q,dict(current_place_id='C',actual_time=actual,visited_ids=['C'],deadline='11:00')
    r=deepcopy(q); r['start_time']='10:20'; yield 'exact_closing',r,None
    t=deepcopy(q); t['ticket']=dict(place_id='B',start_time='10:40',end_time='11:00')
    for edge in t['transitions']:
        pair=(edge['from_id'],edge['to_id'])
        if pair in {('C','B'),('B','A')}:edge['minutes']={('C','B'):15,('B','A'):10}[pair]
    for budget in (90,95):
        r=deepcopy(t); r['budget_minutes']=budget; yield f'ticket_{budget}',r,None
    t['budget_minutes']=95
    s=dict(current_place_id='C',actual_time='10:26',visited_ids=['C'],deadline='11:35',ticket_status='pending')
    yield 'ticket_late_1',t,s
    yield 'ticket_skipped',t,{**s,'ticket_status':'skipped'}


def evaluate(name,q,state=None):
    expected=reference(q,state)
    for a in 'ABC':
        start=perf_counter_ns(); actual=plan_route(q,a,state=state); duration=(perf_counter_ns()-start)/1e6
        yield dict(scenario=name,algorithm=a,expected=expected,actual=actual,ticket_reachable=actual['ticket']['reachable'],
                   ticket_decision_correct=actual['ticket']['reachable']==expected['ticket_reachable'],route=actual['route'],visit_count=actual['visit_count'],
                   wait_minutes=actual['wait_minutes'],end_time=actual['end_time'],late_minutes=actual['late_minutes'],earliest_arrival=actual['ticket'].get('earliest_arrival'),
                   execution_ms=round(duration,6),matches_reference=matches(actual,expected))


def summary(rows):
    return {a:dict(runs=len(group),feasible_cases=sum(r['expected']['ticket_reachable'] is True for r in group),
                   optimal_routes=sum(r['matches_reference'] and r['expected']['ticket_reachable'] is True for r in group),
                   reference_matches=sum(r['matches_reference'] for r in group),correct_ticket_decisions=sum(r['ticket_decision_correct'] for r in group),
                   total_visits=sum(r['visit_count'] for r in group),total_wait_minutes=sum(r['wait_minutes'] for r in group),
                   mean_execution_ms=round(sum(r['execution_ms'] for r in group)/len(group),6)) for a in 'ABC' for group in [[r for r in rows if r['algorithm']==a]]}


def run():
    data=list(maps()); rows=[]
    for m in data:
        save(ROOT/'data'/f"{m['id']}.json",m)
        for name,q in scenarios(m): rows.extend(evaluate(name,q))
    assert len(rows)==36 and all(r['matches_reference'] for r in rows if r['algorithm']=='C')
    base=[row for name,q,state in baseline_cases() for row in evaluate(name,q,state)]
    assert all(r['matches_reference'] for r in base if r['algorithm']=='C')
    payload=dict(project='JIBEK Joly',map_count=4,scenario_count=12,run_count=36,summary=summary(rows),runs=rows,baseline_runs=base,
                 note='Synthetic experimental maps; timings are single-run measurements on the execution environment, not benchmarks.')
    save(ROOT/'results'/'experiments.json',payload)
    save(ROOT/'results'/'control_schedules.json',{r['scenario']:r['actual'] for r in base if r['algorithm']=='C'})
    fields=['scenario','algorithm','expected_route','expected_ticket_reachable','expected_end_time','route','ticket_reachable','ticket_decision_correct','visit_count','wait_minutes','end_time','late_minutes','earliest_arrival','execution_ms','matches_reference']
    with (ROOT/'results'/'experiments.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=fields); writer.writeheader()
        for r in rows:
            writer.writerow({**{k:r[k] for k in fields if k in r and k!='route'},'route':' → '.join(r['route']),'expected_route':' → '.join(r['expected']['route']),'expected_ticket_reachable':r['expected']['ticket_reachable'],'expected_end_time':r['expected']['end_time']})
    print(json.dumps(payload['summary'],ensure_ascii=False,indent=2))
    for r in rows:
        if r['scenario']=='map3_greedy_trap__original':print(r['algorithm'],r['route'],r['end_time'],r['matches_reference'])
    print('Stage 7 PASS: 4 maps / 12 scenarios / 36 runs;',len(base),'additional baseline runs')
    return payload

if __name__=='__main__': run()
