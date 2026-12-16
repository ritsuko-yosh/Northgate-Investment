"""Read the first sheet of an .xlsx file as dict rows, with the standard library only.

Streams the sheet XML, so large files (the 26 MB grants workbook) stay within memory. Excel date serials in
columns whose name looks like a date are turned into ISO dates. Synthetic class data only.
"""
import re
import zipfile
from datetime import datetime, timedelta
from xml.etree.ElementTree import iterparse

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
DATE_COL = re.compile(r'(date|expiration|timestamp|_ts$|_since$|_start$)')
EPOCH = datetime(1899, 12, 30)


def _col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0):
        n = n * 26 + ord(ch) - 64
    return n - 1


def _shared(z):
    if 'xl/sharedStrings.xml' not in z.namelist():
        return []
    out = []
    with z.open('xl/sharedStrings.xml') as f:
        for ev, el in iterparse(f):
            if el.tag == NS + 'si':
                out.append(''.join(t.text or '' for t in el.iter(NS + 't')))
                el.clear()
    return out


def _sheet_path(z):
    names = sorted(n for n in z.namelist() if re.match(r'xl/worksheets/sheet\d+\.xml$', n))
    return names[0]


def _date(v):
    try:
        x = float(v)
    except ValueError:
        return v
    d = EPOCH + timedelta(days=x)
    return d.strftime('%Y-%m-%d %H:%M:%S') if x % 1 else d.strftime('%Y-%m-%d')


def rows(path, keep=None):
    """Yield dict rows. keep(row_dict_partial) is not used; filter in the caller."""
    with zipfile.ZipFile(path) as z:
        ss = _shared(z)
        header = None
        with z.open(_sheet_path(z)) as f:
            for ev, el in iterparse(f):
                if el.tag != NS + 'row':
                    continue
                vals = {}
                for c in el.iter(NS + 'c'):
                    t = c.get('t')
                    if t == 'inlineStr':
                        v = ''.join(x.text or '' for x in c.iter(NS + 't'))
                    else:
                        ve = c.find(NS + 'v')
                        v = ve.text if ve is not None else ''
                        if t == 's' and v != '':
                            v = ss[int(v)]
                    vals[_col(c.get('r'))] = v
                el.clear()
                if header is None:
                    header = [vals.get(i, '') for i in range(max(vals) + 1)]
                    continue
                row = {h: vals.get(i, '') for i, h in enumerate(header)}
                for h in header:
                    if row[h] and DATE_COL.search(h):
                        row[h] = _date(row[h])
                yield row
