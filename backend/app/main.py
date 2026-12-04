import json
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from .models import PlanRequest, CompleteRequest, Stop
from .optimizer import plan
ROOT=Path(__file__).resolve().parents[2]
app=FastAPI(title='JIBEK Joly',version='1.0.0')
@app.get('/api/health')
def health(): return {'status':'ok'}
@app.get('/api/scenarios/{name}')
def scenario(name:str):
    if name not in ('basic','ticket'): raise HTTPException(404,'Неизвестный сценарий')
    return json.loads((ROOT/'backend/data'/f'{name}.json').read_text(encoding='utf-8'))
@app.post('/api/routes/plan')
def route(q:PlanRequest): return plan(q)
@app.post('/api/routes/replan')
def replan(q:PlanRequest): return plan(q)
@app.post('/api/routes/complete-visit')
def complete(body:CompleteRequest):
    q=body.plan; result=plan(q)
    if not result['stops'] or result['stops'][0]['place_id']!=body.place_id: raise HTTPException(409,'Можно завершить только первый незавершённый визит')
    s=Stop.model_validate(result['stops'][0])
    if body.actual_end<s.start or (s.kind=='ticket' and body.actual_end<s.end): raise HTTPException(422,'Фактический выход раньше допустимого времени')
    updated=q.model_copy(update={'history':q.history+[s.model_copy(update={'actual_end':body.actual_end})]})
    return {'plan':updated.model_dump(),'result':plan(updated)}
@app.post('/api/routes/without-ticket')
def waive(q:PlanRequest):
    if not q.ticket or plan(q)['status']!='ticket_unreachable': raise HTTPException(409,'Отмена доступна только для недостижимого сеанса')
    updated=q.model_copy(update={'ticket_waived':True})
    return {'plan':updated.model_dump(),'result':plan(updated)}
@app.get('/api/experiments/results')
def results():
    path=ROOT/'backend/experiments/results/report.json'
    if not path.exists(): raise HTTPException(404,'Запустите эксперимент')
    return json.loads(path.read_text(encoding='utf-8'))
@app.get('/api/experiments/scenario')
def experiment_scenario(id:str):
    path=ROOT/'backend/experiments/results/inputs.json'
    if not path.exists(): raise HTTPException(404,'Запустите эксперимент')
    for row in json.loads(path.read_text(encoding='utf-8')):
        if row['scenario']==id: return row['input']
    raise HTTPException(404,'Неизвестный экспериментальный сценарий')
app.mount('/', StaticFiles(directory=ROOT/'frontend',html=True),name='frontend')
