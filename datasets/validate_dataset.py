from pathlib import Path
import argparse, json
from generate_dataset import validate
p=argparse.ArgumentParser(); p.add_argument('--data',default='data'); a=p.parse_args()
print(json.dumps(validate(Path(a.data)),indent=2))
