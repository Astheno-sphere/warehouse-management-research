import base64,gzip,hashlib,json,struct
from pathlib import Path
d=Path(__file__).resolve().parents[1]/'docs'/'cad46'
files=json.loads((d/'sources.json').read_text())
for key,f in files.items():
 data=gzip.decompress(b''.join(base64.b64decode((d/p).read_bytes(),validate=True) for p in f['parts']))
 assert len(data)==f['size'] and hashlib.sha256(data).hexdigest()==f['sha']
 if key.endswith('2d'):
  assert all(v in data for v in [b'FRONT',b'RIGHT',b'TOP',b'LWPOLYLINE'])
 else:
  assert len(data)==84+50*struct.unpack_from('<I',data,80)[0]
 print(key,'verified',len(data))
