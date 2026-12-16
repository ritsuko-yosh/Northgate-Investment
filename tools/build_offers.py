"""Build server/data/offers.json: the product-offer plan for the 44 top-list clients (Dominic's v4, Dec 15).

Inputs, all from the Dominic folder:
  Outputs/offer_plan.csv     one row per client: chosen_offer_id decides what is shown (OFF_..., INFO_ONLY,
                             NONE_HUMAN_REVIEW), chosen_product_id, EV, licensed rep, holdout
  Outputs/offer_ev.csv       every offer considered, with ev_usd (explanation only, never decides on its own)
  Outputs/in_app_notes.csv   the in-app note text, safety checked, PENDING until approved
  Outputs/reason_tags.csv    the reason behind each offer, with the exact message quote when there is one
  Data/06_Products_addon/products.csv, tools/Option5_Code/offer_rules.csv   names

The file stays under server/data and is never served to the browser. Expected value is for staff only: the server
never sends it to a client view. Code decides what is shown, not AI. Synthetic class data only.

Run: python3 tools/build_offers.py <path to the Dominic folder>
"""
import csv
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'server', 'data', 'offers.json')


def read(*parts):
    with open(os.path.join(*parts), newline='') as f:
        return list(csv.DictReader(f))


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return int(f) if f.is_integer() else round(f, 2)


def flag(v):
    return str(v).strip().lower() in ('true', '1', 'yes')


def main(dom):
    plan = read(dom, 'Outputs', 'offer_plan.csv')
    ev = read(dom, 'Outputs', 'offer_ev.csv')
    notes = {r['client_id']: r for r in read(dom, 'Outputs', 'in_app_notes.csv')}
    tags = read(dom, 'Outputs', 'reason_tags.csv')
    products = {r['product_id']: r for r in read(dom, 'Data', '06_Products_addon', 'products.csv')}
    rules = {r['offer_id']: r for r in read(dom, 'tools', 'Option5_Code', 'offer_rules.csv')}

    clients = {}
    for p in plan:
        cid = p['client_id']
        chosen = p['chosen_offer_id']
        n = notes.get(cid)
        considered = [{
            'reason': e['reason'], 'offer_id': e['offer_id'], 'offer_name': rules.get(e['offer_id'], {}).get('offer_name', e['offer_id']),
            'product_id': e['product_id'], 'product_name': products.get(e['product_id'], {}).get('product_name', e['product_id']),
            'ev_usd': num(e['ev_usd']), 'annual_revenue_usd': num(e['annual_revenue_usd']), 'lift_pp': num(e['lift_pp']),
            'lift_source': e['lift_source'], 'revenue_rate_pct': num(e['revenue_rate_pct']),
            'aum_that_stays_usd': num(e['aum_that_stays_usd']), 'offer_cost_usd': num(e['offer_cost_usd']),
            'rm_time_usd': num(e['rm_time_usd']), 'break_even_lift_pp': num(e['break_even_lift_pp']),
            'licensed_rep_required': e['licensed_rep_required'], 'chosen': e['offer_id'] == chosen,
        } for e in ev if e['client_id'] == cid]
        considered.sort(key=lambda o: -(o['ev_usd'] if o['ev_usd'] is not None else -1e9))
        clients[cid] = {
            'rank': num(p['rank']), 'rm_id': p['assigned_rm_id'], 'rm_name': p['rm_name'],
            'chosen_offer_id': chosen,
            'kind': 'offer' if chosen.startswith('OFF_') else 'human_review' if chosen == 'NONE_HUMAN_REVIEW' else 'info_only',
            'offer_name': rules.get(chosen, {}).get('offer_name') if chosen.startswith('OFF_') else None,
            'why_it_keeps_assets': rules.get(chosen, {}).get('why_it_only_works_if_assets_stay') if chosen.startswith('OFF_') else None,
            'product_id': p['chosen_product_id'] or None,
            'product_name': products.get(p['chosen_product_id'], {}).get('product_name') if p['chosen_product_id'] else None,
            'ev_usd': num(p['chosen_ev_usd']), 'annual_revenue_usd': num(p['annual_revenue_usd']),
            'break_even_lift_pp': num(p['break_even_lift_pp']),
            'licensed_rep_required': p['licensed_rep_required'] or 'none',
            'value_tier': p['value_tier'] or None, 'holdout': flag(p['holdout']), 'channels': p['channels'],
            'unknown_rules': p['rm_check_unknown_rules'] or None, 'why': p['why'],
            'reasons': [r for r in p['reasons'].split(';') if r],
            'evidence': [{'reason': t['reason'], 'source': t['source'], 'evidence': t['evidence'], 'message_id': t['message_id'] or None}
                         for t in tags if t['client_id'] == cid],
            'considered': considered,
            'note': {
                'language': n['language'], 'text': n['note_text'], 'buttons': [b.strip() for b in n['buttons'].split('|')],
                'button_style': n['button_style'], 'rm_call_also': flag(n['rm_call_also']),
                'approval_status': n['approval_status'], 'second_check': n['second_check'],
                'second_check_notes': n['second_check_notes'] or None,
            } if n else None,
        }

    doc = {
        'version': 'offer_plan v4, 2026-12-15',
        'note': 'Synthetic class data. Top-list clients only. Expected value is an ASSUMPTION-based estimate for staff; clients never see it. Built by tools/build_offers.py.',
        'lift_source_to_confirm': 'offer_ev.csv labels lift as "holdout minus offered"; the data owner should confirm the direction.',
        'clients': clients,
    }
    with open(OUT, 'w') as f:
        json.dump(doc, f, separators=(',', ':'), ensure_ascii=False)
    kinds = {}
    for c in clients.values():
        kinds[c['kind']] = kinds.get(c['kind'], 0) + 1
    licensed = sum(1 for c in clients.values() if c['kind'] == 'offer' and c['licensed_rep_required'] != 'none')
    print(f'{len(clients)} clients -> {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT) // 1024} KB): {kinds}; {licensed} offers need a licensed advisor; {sum(1 for c in clients.values() if c["note"])} notes')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
