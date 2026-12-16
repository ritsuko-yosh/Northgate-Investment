"""Build server/data/portal.json: what a demo client sees about their own account in the client portal.

Only clients who have a client sign-in in server/users.json are included (today: Vikram Cook, C123457). From the
team's full dataset it takes:
  - the stock plan account and its balances (clients.xlsx + client_holdings.csv + products.csv)
  - the lots still held: RSU grants and ESPP purchases, with cost basis and market value (grants.xlsx)
  - account activity the client would see: ESPP purchases and refunds (grants.xlsx)
  - key dates: upcoming vests, SAR expiry, ESPP qualifying date, phantom payout (clients.xlsx + grants.xlsx)
  - their own message history (communications.xlsx + product_messages.csv) and their RM's name and phone
    (relationship_managers.csv)
  - which product types they have and don't have (server/data/data.json, from the team's results)

Nothing staff-only goes in: no score, rank, reasons, messages, offer, expected value, RM notes, or personal data
such as date of birth, salary, email or phone. The file stays under server/data and is handed out only to the
signed-in client it belongs to. Synthetic class data only.

Run: python3 -I tools/build_portal.py <path to the Dominic folder>
"""
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx_rows import rows  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USERS = os.path.join(ROOT, 'server', 'users.json')
DATA = os.path.join(ROOT, 'server', 'data', 'data.json')
AS_OF = '2026-12-11'
MESSAGE_FIELDS = {'message_id': 'id', 'timestamp': 'ts', 'direction': 'dir', 'sender_name': 'who', 'channel': 'channel', 'subject': 'subject', 'body': 'body'}
OUT = os.path.join(ROOT, 'server', 'data', 'portal.json')


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return int(f) if f.is_integer() else round(f, 4)


def money(v):
    n = num(v)
    return None if n is None else round(n, 2)


def main(dominic):
    ids = {u['client_id'] for u in json.load(open(USERS))['users'] if u.get('role') == 'client'}
    full = os.path.join(dominic, 'Data', '03_Full_dataset', 'csv')
    addon = os.path.join(dominic, 'Data', '06_Products_addon')
    out = {cid: {'account': None, 'lots': [], 'activity': [], 'key_dates': [], 'messages': []} for cid in ids}
    sample = os.path.join(dominic, 'Data', '02_Sample_200_Clients')
    rms = {r['rm_id']: r for r in csv.DictReader(open(os.path.join(sample, 'relationship_managers.csv')))}
    data = json.load(open(DATA))
    for c in data['clients']:
        if c['client_id'] in ids:
            o = out[c['client_id']]
            rm = rms.get(c.get('assigned_rm_id')) or {}
            o['rm'] = {'name': rm.get('rm_name') or c.get('rm_name'), 'phone': rm.get('rm_phone') or None}
            has = [x for x in (c.get('has_products') or '').split(';') if x and x != 'none']
            o['products'] = {'has': ['stock_plan'] + has, 'not_held': [x for x in (c.get('missing_products') or '').split(';') if x]}

    for r in rows(os.path.join(full, 'clients.xlsx')):
        cid = r.get('client_id')
        if cid not in ids:
            continue
        out[cid]['summary'] = {
            'employer_name': r.get('employer_name'),
            'price_usd': money(r.get('current_price_usd')),
            'rsu_shares': num(r.get('rsu_shares_held')), 'rsu_value_usd': money(r.get('rsu_value_usd')),
            'espp_shares': num(r.get('espp_shares_held')), 'espp_value_usd': money(r.get('espp_value_usd')),
            'cash_usd': money(r.get('cash_balance_usd')),
            'total_usd': money(r.get('transferable_value_usd')),
            'cost_basis_usd': money(r.get('cost_basis_usd')),
            'unrealized_gain_usd': money(r.get('unrealized_gain_usd')),
            'next_espp_qualifying_date': (r.get('next_espp_qualifying_date') or '')[:10] or None,
        }
        for f, label in (('next_sar_expiration_date', 'SAR exercise deadline'), ('next_espp_qualifying_date', 'ESPP qualifying date (earliest lot not yet qualified)'), ('next_phantom_payout_date', 'Phantom stock payout')):
            d = (r.get(f) or '')[:10]
            if d and d >= AS_OF:
                out[cid]['key_dates'].append({'date': d, 'what': label})

    names = {p['product_id']: p['product_name'] for p in csv.DictReader(open(os.path.join(addon, 'products.csv')))}
    for r in csv.DictReader(open(os.path.join(addon, 'client_holdings.csv'))):
        if r['client_id'] in ids and r['account_status'] == 'open':
            out[r['client_id']].setdefault('accounts', []).append({
                'product_name': names.get(r['product_id'], r['product_id']).split(' (')[0],
                'open_date': r['open_date'] or None, 'balance_usd': money(r['balance_usd']),
            })

    for r in rows(os.path.join(full, 'grants.xlsx')):
        cid = r.get('client_id')
        if cid not in ids:
            continue
        o = out[cid]
        espp = r.get('award_type') == 'ESPP'
        held = num(r.get('shares_held')) or 0
        if held > 0:
            o['lots'].append({
                'type': r.get('award_type'),
                'date': (r.get('espp_purchase_date') if espp else r.get('grant_date') or '')[:10],
                'shares': held,
                'cost_basis_per_share_usd': money(r.get('cost_basis_per_share_usd')),
                'market_value_usd': money(r.get('market_value_usd')),
                'qualifying_date': (r.get('espp_qualifying_date') or '')[:10] or None if espp else None,
            })
        nv = (r.get('next_vest_date') or '')[:10]
        if nv and nv >= AS_OF and (num(r.get('units_unvested_outstanding')) or 0) > 0:
            o['key_dates'].append({'date': nv, 'what': f"{r.get('award_type')} vest ({num(r['units_unvested_outstanding'])} units still to vest in this grant)"})
        sx = (r.get('sar_effective_expiration') or '')[:10]
        if r.get('award_type') == 'SAR' and sx and sx >= AS_OF and (num(r.get('sar_units_exercisable')) or 0) > 0:
            o['key_dates'].append({'date': sx, 'what': f"SAR exercise deadline ({num(r['sar_units_exercisable'])} units)"})
        if espp and r.get('espp_purchase_date') and (num(r.get('units_granted')) or 0) > 0:
            o['activity'].append({'date': r['espp_purchase_date'][:10], 'text': f"ESPP purchase: {num(r['units_granted'])} shares at ${money(r.get('espp_purchase_price_usd')):,.2f}"})
        if espp and r.get('espp_refund_date') and (money(r.get('espp_refund_usd')) or 0) > 0:
            o['activity'].append({'date': r['espp_refund_date'][:10], 'text': f"ESPP contributions refunded: ${money(r['espp_refund_usd']):,.2f}"})

    for r in rows(os.path.join(full, 'communications.xlsx')):
        if r.get('client_id') in ids:
            out[r['client_id']]['messages'].append({v: r.get(k) or '' for k, v in MESSAGE_FIELDS.items()})
    for r in csv.DictReader(open(os.path.join(addon, 'product_messages.csv'), newline='')):
        if r.get('client_id') in ids:
            out[r['client_id']]['messages'].append({v: r.get(k) or '' for k, v in MESSAGE_FIELDS.items()})

    # In the dataset the firm itself is still called by the real firm's name in a few chat replies. The client is
    # on the Northgate portal, so their own firm is Northgate here. Other firms keep their names, as in the data.
    for o in out.values():
        for m in o['messages']:
            for k in ('body', 'subject'):
                m[k] = m[k].replace('Fidelity', 'Northgate')
        o['messages'].sort(key=lambda m: m['ts'], reverse=True)
        seen = set()
        o['key_dates'] = [d for d in sorted(o['key_dates'], key=lambda d: d['date']) if not (d['date'], d['what'][:20]) in seen and not seen.add((d['date'], d['what'][:20]))]
        o['lots'].sort(key=lambda x: (x['type'], x['date']))
        o['activity'].sort(key=lambda x: x['date'], reverse=True)
        o.pop('account', None)
    json.dump({'version': 1, 'note': 'Synthetic class data. Client-facing account facts only, one client per sign-in.', 'clients': out},
              open(OUT, 'w'), indent=1)
    for cid, o in out.items():
        s = o.get('summary', {})
        print(cid, 'lots', len(o['lots']), 'activity', len(o['activity']), 'dates', o['key_dates'], 'messages', len(o['messages']), 'rm', o.get('rm'), 'products', o.get('products'), 'total', s.get('total_usd'), 'accounts', len(o.get('accounts', [])))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 -I tools/build_portal.py <path to the Dominic folder>')
    main(sys.argv[1])
