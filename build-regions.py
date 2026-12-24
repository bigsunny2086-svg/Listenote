"""Convert sapics/ip-location-db user-country IPv4 and IPv6 CSVs to local search tables.
Run with Python 3.10+ and the directory containing the two verified CSV files.
"""
import gzip
import ipaddress
from pathlib import Path
import sys

root=Path(__file__).resolve().parent
folder=Path(sys.argv[1])
for version in (4,6):
    rows=bytearray()
    last=-1
    parse=ipaddress.IPv4Address if version==4 else ipaddress.IPv6Address
    record_size=10 if version==4 else 34
    with (folder/f'user-country-ipv{version}.csv').open(encoding='ascii') as csv:
        for line in csv:
            start,end,code=line.strip().split(',')
            a,b=parse(start),parse(end)
            if not last<int(a)<=int(b) or len(code)!=2 or not code.isalpha():
                raise ValueError(line)
            rows.extend(a.packed+b.packed+code.upper().encode('ascii'))
            last=int(b)
    target=root/f'countries{version}.gz'
    target.write_bytes(gzip.compress(rows,compresslevel=6,mtime=0))
    print(target.name,len(rows)//record_size,'ranges',target.stat().st_size,'bytes')
