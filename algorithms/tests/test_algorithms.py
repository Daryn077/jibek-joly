from copy import deepcopy
import random
import pytest
from algorithms import load_default_map, plan_route, replan_route
from algorithms.reference import reference, matches
from algorithms.experiments import maps, scenarios, baseline_cases


def request(budget=60, start='10:00', interests=('music',)):
    return dict(**load_default_map(), start_time=start,budget_minutes=budget,interests=list(interests))


def ticket_request(budget=95):
    q=request(budget)
    q['ticket']={'place_id':'B','start_time':'10:40','end_time':'11:00'}
    for e in q['transitions']:
        if (e['from_id'],e['to_id'])==('C','B'):e['minutes']=15
        if (e['from_id'],e['to_id'])==('B','A'):e['minutes']=10
    return q


def state(actual,deadline='11:00',ticket_status=None):
    s=dict(current_place_id='C',actual_time=actual,visited_ids=['C'],deadline=deadline)
    if ticket_status:s['ticket_status']=ticket_status
    return s


def test_default_map():
    m=load_default_map();assert [p['id'] for p in m['places']]==list('ABCD')
    assert len(m['transitions'])==16
    assert all(e['minutes']==(10 if e['from_id']=='S' else 5) for e in m['transitions'])


def test_60_minutes():
    r=plan_route(request());assert r['route']==['C','A'] and r['end_time']=='10:55' and r['remaining_minutes']==5
    assert [(v['start_time'],v['end_time']) for v in r['visits']]==[('10:10','10:25'),('10:30','10:55')]
    assert r['total_minutes']==r['transition_minutes']+r['wait_minutes']+r['visit_minutes']==55


def test_40_minutes():
    r=plan_route(request(40));assert r['route']==['C'] and r['end_time']=='10:25'


def test_late_start():
    r=plan_route(request(start='10:35'));assert r['route']==['A'] and r['visits'][0]['start_time']=='10:45' and r['end_time']=='11:10'


def test_waiting():
    q=request(60);q['places']=[p for p in q['places'] if p['id']=='A'];q['transitions']=[e for e in q['transitions'] if e['from_id']=='S' and e['to_id']=='A']
    r=plan_route(q);assert r['route']==['A'] and r['wait_minutes']==20 and r['end_time']=='10:55'


def test_exact_close():
    r=plan_route(request(start='10:20'));assert r['route']==['C','A'] and r['visits'][0]['end_time']=='10:45'


def test_no_matching():
    r=plan_route(request(interests=('sport',)));assert r['route']==[] and r['status']=='no_feasible_visits'
    assert all(e['reason']=='interest_mismatch' for e in r['excluded_places'])


@pytest.mark.parametrize('actual,expected,end,left,deficit',[('10:29',['A'],'10:59',1,0),('10:31',[],'10:31',29,1)])
def test_exit_C(actual,expected,end,left,deficit):
    r=replan_route(request(),state(actual))['result'];assert r['route']==expected and r['end_time']==end and r['remaining_minutes']==left
    assert r['visited_ids']==['C'] and r['deadline']=='11:00' and r['deficit_minutes']==deficit


def test_replan_availability_and_immutability():
    q=request();s=state('10:25');before=deepcopy((q,s))
    r=replan_route(q,s,place_updates={'A':{'available':False}})
    assert r['result']['route']==[] and r['result']['visited_ids']==['C'] and (q,s)==before
    assert any(e['place_id']=='A' and e['reason']=='unavailable' for e in r['result']['excluded_places'])


@pytest.mark.parametrize('budget,route,end,deficit',[(90,['C','B'],'11:00',5),(95,['C','B','A'],'11:35',0)])
def test_ticket_budgets(budget,route,end,deficit):
    r=plan_route(ticket_request(budget));assert r['route']==route and r['end_time']==end and r['deficit_minutes']==deficit
    b=next(v for v in r['visits'] if v['place_id']=='B');assert b['is_ticket'] and b['arrival_time']=='10:40' and b['end_time']=='11:00'


def test_ticket_late_and_skip():
    q=ticket_request();s=state('10:26','11:35','pending');r=replan_route(q,s)
    assert r['result']['status']=='ticket_unreachable' and r['result']['ticket']['earliest_arrival']=='10:41'
    assert r['result']['late_minutes']==1 and r['result']['route']==[] and r['state']['ticket_status']=='pending'
    new=replan_route(q,s,skip_ticket=True);assert new['result']['route']==['A'] and new['result']['end_time']=='10:56'
    assert new['state']['ticket_status']=='skipped' and s['ticket_status']=='pending' and new['result']['visited_ids']==['C']


def test_directed_transitions():
    q=ticket_request();r=plan_route(q);assert [v['transition_minutes'] for v in r['visits']]==[10,15,10]
    # Increase C->B alone. B->C remains 5; no C before ticket possible.
    x=replan_route(q,dict(actual_time='10:00'),transition_updates=[dict(from_id='C',to_id='B',minutes=20)])
    assert x['result']['route']==['B','A']
    assert next(e['minutes'] for e in x['request']['transitions'] if (e['from_id'],e['to_id'])==('B','C'))==5


def test_ticket_completed_no_repeat():
    q=ticket_request();r=plan_route(q,state=dict(current_place_id='B',actual_time='11:00',visited_ids=['C','B'],ticket_status='completed'))
    assert r['route']==['A'] and r['ticket']['status']=='completed' and set(r['route']).isdisjoint(r['visited_ids'])


def test_no_repeat_and_tie_break():
    q=request(25);q['interests']=['all']
    for p in q['places']:
        p.update(open_time='10:00',close_time='12:00',duration_minutes=15)
    assert plan_route(q)['route']==['A']
    assert plan_route(q,state=dict(visited_ids=['A']))['route']==['B']


def test_ticket_unavailable_and_budget():
    q=ticket_request(50);r=plan_route(q);assert 'ticket_exceeds_deadline' in r['ticket']['reasons'] and r['ticket']['deficit_minutes']==10
    q=ticket_request();next(p for p in q['places'] if p['id']=='B')['available']=False
    assert all('ticket_place_unavailable' in plan_route(q,a)['ticket']['reasons'] for a in 'ABC')


@pytest.mark.parametrize('field,value',[('budget_minutes',-1),('budget_minutes',True),('start_time','10:70'),('start_time','bad'),('interests',42),('places',None)])
def test_invalid_request(field,value):
    q=request();q[field]=value
    with pytest.raises(ValueError):plan_route(q)


@pytest.mark.parametrize('kind',['duplicate','negative_edge','bad_hours','unknown_edge','unknown_ticket','changed_deadline','duplicate_history','invalid_skip'])
def test_invalid_detail(kind):
    q=request();s={};kwargs={}
    if kind=='duplicate':q['places'].append(deepcopy(q['places'][0]))
    if kind=='negative_edge':q['transitions'][0]['minutes']=-1
    if kind=='bad_hours':q['places'][0]['close_time']='09:00'
    if kind=='unknown_edge':q['transitions'][0]['to_id']='Z'
    if kind=='unknown_ticket':q['ticket']=dict(place_id='Z',start_time='10:40',end_time='11:00')
    if kind=='changed_deadline':s['deadline']='11:10'
    if kind=='duplicate_history':s['visited_ids']=['C','C']
    if kind=='invalid_skip':kwargs['skip_ticket']=True
    before=deepcopy((q,s))
    with pytest.raises(ValueError):replan_route(q,s,**kwargs)
    assert (q,s)==before


@pytest.mark.parametrize('name,q',[(name,q) for m in maps() for name,q in scenarios(m)])
def test_experiment_reference(name,q):
    assert matches(plan_route(q),reference(q)),name


@pytest.mark.parametrize('name,q,s',list(baseline_cases()))
def test_baseline_reference(name,q,s):
    assert matches(plan_route(q,state=s),reference(q,s)),name


def test_greedy_trap_and_map_features():
    ms=list(maps()); q=ms[2]['request']
    assert plan_route(q,'B')['route']==['A','E'] and plan_route(q)['route']==['B','C','A','E']
    assert any(v['wait_minutes']>0 and not v['is_ticket'] for v in plan_route(ms[0]['request'])['visits'])
    r=plan_route(ms[1]['request']); assert any(v['place_id']=='A' and v['end_time']=='10:20' for v in r['visits'])
    r=plan_route(ms[3]['request']);assert r['ticket']['earliest_arrival']=='10:15' and r['late_minutes']==5


@pytest.mark.parametrize('seed',range(60))
def test_random_reference(seed):
    rng=random.Random(seed);q=request(rng.randint(20,120),interests=('all',))
    for p in q['places']:
        op=rng.randint(590,650);cl=op+rng.randint(10,90)
        p.update(open_time=op,close_time=cl,duration_minutes=rng.randint(5,30),available=rng.random()>.15)
    for e in q['transitions']:e['minutes']=rng.randint(0,25)
    if seed%2:q['ticket']=dict(place_id=rng.choice(list('ABCD')),start_time=640,end_time=660)
    assert matches(plan_route(q),reference(q))
