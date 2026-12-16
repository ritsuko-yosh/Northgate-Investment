"""Build server/data/referrals.json: what a licensed advisor needs to work a referral.

For every client referred to a licensed advisor in server/data/data.json, collect from the team's full dataset:
  - key dates and plan facts (clients.xlsx)
  - equity grants: RSU, ESPP, SAR and phantom, with vest, qualifying and expiry dates (grants.xlsx)
  - accounts held at Northgate (client_holdings.csv + products.csv)
  - the full message history: communications.xlsx plus the Dec 15 product messages (product_messages.csv)

Only referred clients are included, and only the fields the advisor needs: no date of birth, email, phone, address
or salary. The file lives under server/data and is never served to the browser whole; the server hands out one
client at a time after a scope check. Synthetic class data only.

Run: python3 tools/build_referrals.py <path to the Dominic folder>
"""
import csv
import json
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx_rows import rows  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'server', 'data', 'data.json')
OUT = os.path.join(ROOT, 'server', 'data', 'referrals.json')

PROFILE_FIELDS = [
    'employment_status', 'separation_date', 'separation_reason', 'employer_name', 'section16_officer',
    'in_blackout_at_separation', 'has_10b5_1_plan', 'award_types_held', 'client_segment', 'preferred_language',
    'rsu_shares_held', 'espp_shares_held', 'transferable_value_usd', 'sar_intrinsic_value_usd',
    'unvested_outstanding_value_usd',
]
KEY_DATES = [
    ('next_sar_expiration_date', 'SAR expiry'),
    ('next_espp_qualifying_date', 'ESPP qualifying date'),
    ('next_phantom_payout_date', 'Phantom stock payout'),
    ('separation_date', 'Left the employer'),
    ('life_event_date', 'Life event'),
]
GRANT_FIELDS = [
    'grant_id', 'award_type', 'grant_type', 'status', 'grant_date', 'units_granted', 'units_vested',
    'units_unvested_outstanding', 'units_forfeited', 'next_vest_date', 'shares_held', 'market_value_usd',
    'espp_purchase_date', 'espp_qualifying_date', 'sar_units_exercisable', 'sar_effective_expiration',
    'sar_intrinsic_value_usd', 'phantom_next_payout_date', 'phantom_pending_value_usd',
]
MESSAGE_FIELDS = {
    'message_id': 'id', 'thread_id': 'thread', 'timestamp': 'ts', 'direction': 'dir', 'sender_name': 'who',
    'sender_role': 'role', 'channel': 'channel', 'subject': 'subject', 'body': 'body', 'language': 'language',
}


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return v if v not in ('', None) else None
    return int(f) if f.is_integer() else round(f, 2)


def flag(v):
    return {'1': True, 'True': True, 'true': True, '0': False, 'False': False, 'false': False}.get(v, v or None)


def main(dominic):
    data = json.load(open(DATA))
    referred = {}
    for rm in data['rms']:
        for k in rm['cases']:
            if 'Licensed advisor' in (k.get('route') or k.get('queue') or ''):
                referred.setdefault(k['client_id'], rm['rm_id'])
    ids = set(referred)
    full = os.path.join(dominic, 'Data', '03_Full_dataset', 'csv')
    addon = os.path.join(dominic, 'Data', '06_Products_addon')

    out = {cid: {'rm_id': rm, 'profile': {}, 'key_dates': [], 'grants': [], 'holdings': [], 'messages': []}
           for cid, rm in referred.items()}

    for r in rows(os.path.join(full, 'clients.xlsx')):
        cid = r.get('client_id')
        if cid not in ids:
            continue
        o = out[cid]
        o['name'] = f"{r['first_name']} {r['last_name']}"
        o['profile'] = {f: (flag(r.get(f)) if f in ('section16_officer', 'in_blackout_at_separation', 'has_10b5_1_plan') else num(r.get(f))) for f in PROFILE_FIELDS}
        for f, label in KEY_DATES:
            if r.get(f):
                extra = r.get('life_event') if f == 'life_event_date' else None
                o['key_dates'].append({'type': f"{label}: {extra.replace('_', ' ')}" if extra else label, 'date': r[f][:10]})

    for r in rows(os.path.join(full, 'grants.xlsx')):
        if r.get('client_id') in ids:
            out[r['client_id']]['grants'].append({f: num(r.get(f)) for f in GRANT_FIELDS})

    names = {p['product_id']: p['product_name'] for p in csv.DictReader(open(os.path.join(addon, 'products.csv')))}
    for r in csv.DictReader(open(os.path.join(addon, 'client_holdings.csv'))):
        if r['client_id'] in ids:
            out[r['client_id']]['holdings'].append({
                'product_id': r['product_id'], 'product_name': names.get(r['product_id'], r['product_id']),
                'account_status': r['account_status'], 'open_date': r['open_date'] or None,
                'close_date': r['close_date'] or None, 'balance_usd': num(r['balance_usd']),
            })

    for r in rows(os.path.join(full, 'communications.xlsx')):
        if r.get('client_id') in ids:
            out[r['client_id']]['messages'].append({v: r.get(k) or '' for k, v in MESSAGE_FIELDS.items()})

    # The Products add-on (Dec 15) has 1,800 newer product messages; a referred client's history includes theirs.
    with open(os.path.join(dominic, 'Data', '06_Products_addon', 'product_messages.csv'), newline='') as f:
        for r in csv.DictReader(f):
            if r.get('client_id') in ids:
                out[r['client_id']]['messages'].append({v: r.get(k) or '' for k, v in MESSAGE_FIELDS.items()})

    for o in out.values():
        o['key_dates'].sort(key=lambda d: d['date'])
        o['grants'].sort(key=lambda g: (str(g.get('award_type')), str(g.get('grant_date'))))
        o['messages'].sort(key=lambda m: m['ts'])

    doc = {
        'as_of': data['as_of'],
        'note': 'Synthetic class data. Referred clients only. Built by tools/build_referrals.py from the team dataset (Dec 11) and the Products add-on (Dec 15).',
        'clients': out,
    }
    with open(OUT, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    missing = {k: [c for c, o in out.items() if not o[k]] for k in ('profile', 'grants', 'holdings', 'messages')}
    print(f'{len(out)} referred clients -> {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT) // 1024} KB)')
    for k, v in missing.items():
        print(f'  without {k}: {len(v)} {v[:5]}')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
