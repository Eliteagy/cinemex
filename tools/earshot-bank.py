"""Render earshot's sound bank (Leonxlnx/earshot, MIT, 252 synthesised SFX) into a folder that
Cinemex reads like the SFX Kit: <out>/sounds/<category>/<name>.wav + <out>/sounds.json.

Run once with earshot's own venv (the WAVs are made on this PC and never go into the repo):

    <earshot>/.venv/Scripts/python.exe -I tools/earshot-bank.py <earshot repo> <out dir>

Levels follow the SFX Kit scale: each sound's loudest 150 ms is brought to about -20.5 LUFS, with
the sample peak kept at -3 dBFS or less, so earshot and kit sounds sit together in a mix.
"""
import json
import os
import sys

TARGET_LUFS = -20.5
PEAK_CEIL_DB = -3.0


def label_of(sound_id):
    cat, _, member = sound_id.partition('/')
    pro = cat.startswith('pro_')
    words = (cat[4:] if pro else cat).replace('_', ' ')
    name = f"{words.capitalize()} {member.replace('_', ' ')}".strip()
    return f"{name} (pro)" if pro else name


def main():
    if len(sys.argv) != 3:
        sys.exit('usage: earshot-bank.py <earshot repo> <out dir>')
    repo, out = (os.path.abspath(a) for a in sys.argv[1:])
    sys.path.insert(0, repo)
    import numpy as np
    import soundfile as sf
    from earshot.forge import bank

    rows = bank.list_sounds()
    sounds = []
    for i, row in enumerate(rows, 1):
        sid = row['id']
        try:
            y, meta = bank.render(sid, checks=False)
        except Exception as e:  # one broken recipe must not stop the other 251
            print(f'[{i}/{len(rows)}] {sid}: FAILED {e}', flush=True)
            continue
        y = np.asarray(y, np.float32)
        peak = float(np.max(np.abs(y))) or 1.0
        lufs = meta.get('lufs_m_max')
        gain_db = (TARGET_LUFS - lufs) if isinstance(lufs, (int, float)) else 0.0
        gain_db = min(gain_db, PEAK_CEIL_DB - 20 * np.log10(peak))
        y = y * (10 ** (gain_db / 20))
        cat = row['category']
        rel = f"sounds/{cat}/{sid.replace('/', '_')}.wav"
        dst = os.path.join(out, *rel.split('/'))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        sf.write(dst, y, 48000, subtype='PCM_24')
        sounds.append({
            'id': f"earshot-{sid.replace('/', '-')}",
            'name': label_of(sid),
            'file': rel,
            'category': cat,
            'duration': round(len(y) / 48000, 4),
            'description': row.get('notes') or '',
            'tags': ['earshot', *[k for k in (row.get('kinds') or []) if isinstance(k, str)]],
            'sync': {'at': round(float(meta.get('peak_s', row.get('peak_s', 0)) or 0), 4)},
        })
        print(f'[{i}/{len(rows)}] {sid}', flush=True)
    data = {
        'name': 'earshot bank',
        'version': getattr(bank, 'VERSION', ''),
        'license': 'MIT (earshot by Leon Lin); sounds synthesised on this PC',
        'sounds': sounds,
    }
    with open(os.path.join(out, 'sounds.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f'done: {len(sounds)} of {len(rows)} sounds in {out}', flush=True)


if __name__ == '__main__':
    main()
