import json
from pathlib import Path
ROOT=Path(__file__).parent/'datasets'
def build(name, count, special):
    ids=list('ABCDEF'[:count-1])+['T']
    places=[dict(id=i,name=f'Площадка {i}',tags=['music'] if i!='T' else ['craft'],opening=600,closing=740,duration=10,available=True,description='Учебная площадка') for i in ids]
    tr={s:{d:5 for d in ids if d!=s} for s in ['S']+ids}
    q=dict(places=places,transitions=tr,start=600,budget=95,interest='music',ticket=dict(place_id='T',start=650,end=660),history=[],ticket_waived=False)
    ps={p['id']:p for p in places};ps['T']['duration']=10
    if special=='waiting':ps['A']['opening']=620;ps['B']['opening']=670
    if special=='boundary':ps['A']['closing']=615;ps['A']['duration']=10;ps['B']['opening']=670
    if special=='greedy':
        ps['A'].update(duration=5,closing=650);ps['B'].update(duration=10,closing=650)
        tr['A']['B']=45;tr['B']['A']=5
        for i in ids:
            if i not in 'ABT':ps[i]['opening']=660;ps[i]['duration']=5
    if special=='impossible':
        q['ticket'].update(start=610,end=620)
        for i in tr:
            if i!='T':tr[i]['T']=20
    out=dict(name=name,feature=special,change_edge=['S','T'] if special=='impossible' else ['B','T'],input=q)
    (ROOT/f'{name}.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
if __name__=='__main__':
    ROOT.mkdir(exist_ok=True)
    for i,(n,s) in enumerate([(5,'waiting'),(6,'boundary'),(7,'greedy'),(5,'impossible')],1):build(f'map_{i:02}',n,s)
