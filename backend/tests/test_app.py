import copy,json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.models import PlanRequest
from backend.app.optimizer import plan
from backend.experiments.reference import reference
from backend.experiments.run import run
client=TestClient(app)
def scenario(name='basic',**kw):
    d=client.get(f'/api/scenarios/{name}').json();d.update(kw);return d

def calc(d):
    response=client.post('/api/routes/plan',json=d);assert response.status_code==200,response.text;return response.json()

@pytest.mark.parametrize('start,budget,ids,finish,remain',[(600,60,['C','A'],655,5),(600,40,['C'],625,15),(635,60,['A'],670,25),(620,60,['C','A'],675,5),(600,9,[],600,9)])
def test_basic(start,budget,ids,finish,remain):
    # 620 + 10 + 15 = 645, exactly at closing; then A to 675.
    r=calc(scenario(start=start,budget=budget));assert (r['route_ids'],r['finish'],r['remaining_minutes'])==(ids,finish,remain)

@pytest.mark.parametrize('budget,ids,finish,deficit',[(90,['C','B'],660,5),(95,['C','B','A'],695,None)])
def test_ticket(budget,ids,finish,deficit):
    r=calc(scenario('ticket',budget=budget));assert (r['route_ids'],r['finish'],r['extra_budget_needed'])==(ids,finish,deficit)
    assert r['ticket_reachable'] and sum(s['kind']=='ticket' for s in r['stops'])==1

@pytest.mark.parametrize('actual,ids,finish,remaining',[(629,['A'],659,1),(631,[],631,29)])
def test_replan(actual,ids,finish,remaining):
    d=scenario();v=client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='C',actual_end=actual));assert v.status_code==200,v.text
    r=v.json()['result'];assert (r['route_ids'],r['finish'],r['remaining_minutes'])==(ids,finish,remaining)
    assert r['history'][0]['actual_end']==actual and r['deadline']==660

def test_missed_ticket():
    d=scenario('ticket',budget=95);v=client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='C',actual_end=626)).json();r=v['result']
    assert r['status']=='ticket_unreachable' and r['delay_minutes']==1 and r['earliest_ticket_arrival']==641 and r['history'][0]['place_id']=='C' and not r['stops']
    w=client.post('/api/routes/without-ticket',json=v['plan']);assert w.status_code==200;w=w.json();assert w['plan']['ticket_waived'] and w['result']['route_ids']==['A'] and w['result']['finish']==656
    assert w['result']['history']==r['history']

def test_directed_transition():
    d=scenario('ticket',budget=95);d['transitions']['C']['B']=16;r=calc(d);assert 'C' not in r['route_ids'] or r['route_ids'].index('C')>r['route_ids'].index('B');assert r['ticket_reachable']

def test_unavailable():
    d=scenario();d['places'][0]['available']=False;assert calc(d)['route_ids']==['C']
    d=scenario('ticket');d['places'][1]['available']=False;assert calc(d)['status']=='ticket_unreachable'

def test_closing_boundary():
    assert calc(scenario(start=620,budget=60))['stops'][0]['end']==645
    assert 'C' not in calc(scenario(start=621,budget=60))['route_ids']

@pytest.mark.parametrize('mutation',[lambda d:d.update(budget=-1),lambda d:d.update(budget=0),lambda d:d.update(budget=1.5),lambda d:d['places'].append(d['places'][0]),lambda d:d['places'][0].update(opening=800),lambda d:d['transitions']['S'].update(A=0),lambda d:d['transitions']['S'].pop('A'),lambda d:d.update(start=1400,budget=100)])
def test_invalid(mutation):
    d=scenario();mutation(d);assert client.post('/api/routes/plan',json=d).status_code==422

def test_completion_order_and_repeat():
    d=scenario();assert client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='A',actual_end=655)).status_code==409
    v=client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='C',actual_end=625)).json();assert client.post('/api/routes/complete-visit',json=dict(plan=v['plan'],place_id='C',actual_end=625)).status_code==409

def test_cannot_waive_reachable():
    assert client.post('/api/routes/without-ticket',json=scenario('ticket')).status_code==409

def test_exact_session_completion():
    d=scenario('ticket',budget=95);v=client.post('/api/routes/complete-visit',json=dict(plan=d,place_id='C',actual_end=625)).json();assert v['result']['route_ids']==['B','A']
    assert client.post('/api/routes/complete-visit',json=dict(plan=v['plan'],place_id='B',actual_end=659)).status_code==422
    w=client.post('/api/routes/complete-visit',json=dict(plan=v['plan'],place_id='B',actual_end=660)).json();assert w['result']['route_ids']==['A']

def test_tie_id():
    d=scenario();d['places'][0].update(opening=600,closing=720,duration=15);d['budget']=25;assert calc(d)['route_ids']==['A']

def test_experiment():
    summary,rows=run();assert len(rows)==36 and summary[2]['reachability_correct']==12 and summary[2]['optimal']==summary[2]['feasible']
    assert any(r['mode']=='B' and r['actual_visits']<r['expected_visits'] for r in rows)

def test_frontend_and_results():
    assert 'JIBEK Joly' in client.get('/').text;assert client.get('/api/health').json()=={'status':'ok'};assert len(client.get('/api/experiments/results').json()['rows'])==36

def test_experiment_open_in_planner():
    response=client.get('/api/experiments/scenario',params={'id':'map_03/original'});assert response.status_code==200
    r=calc(response.json());assert r['route_ids']==['B','A','T','C','D','E']
    assert client.get('/api/experiments/scenario',params={'id':'bad'}).status_code==404
