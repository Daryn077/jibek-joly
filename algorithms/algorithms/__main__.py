"""CLI for reproducible jury demonstrations; no server required."""
import argparse
import json
from pathlib import Path
from . import load_default_map, plan_route, replan_route
from .experiments import baseline_cases

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--case',default='ticket_95',choices=[name for name,_,_ in baseline_cases()])
parser.add_argument('--request',type=Path,help='Use custom JSON request instead of a built-in case')
parser.add_argument('--state',type=Path,help='Optional JSON trip state')
parser.add_argument('--algorithm',choices=['A','B','C'],default='C')
parser.add_argument('--transition',nargs=3,metavar=('FROM','TO','MINUTES'),action='append',help='Override directed transition')
parser.add_argument('--skip-ticket',action='store_true',help='Explicit guest consent; only for a pending ticket')
args=parser.parse_args()
if args.request:
    q=json.loads(args.request.read_text(encoding='utf-8'));state={}
else:
    _,q,state=next(x for x in baseline_cases() if x[0]==args.case);state=state or {}
if args.state:state=json.loads(args.state.read_text(encoding='utf-8'))
changes=[dict(from_id=a,to_id=b,minutes=int(m)) for a,b,m in (args.transition or [])]
if changes or args.skip_ticket:
    result=replan_route(q,state,transition_updates=changes,skip_ticket=args.skip_ticket,algorithm=args.algorithm)['result']
else:
    result=plan_route(q,args.algorithm,state=state)
print(json.dumps(result,ensure_ascii=False,indent=2))
