# Expand a Hunspell .dic/.aff (FLAG num) one suffix level deep; print unique words.
import re, sys, unicodedata
aff_path, dic_path = sys.argv[1], sys.argv[2]
sfx, pfx = {}, {}
for line in open(aff_path, encoding='utf-8'):
    p = line.split()
    if len(p) >= 5 and p[0] in ('SFX', 'PFX') and not (len(p) == 4):
        kind, flag, strip, add, cond = p[0], p[1], p[2], p[3], p[4]
        if p[2] in ('Y', 'N') and len(p) == 4: continue
        add_word, _, cont = add.partition('/')
        strip = '' if strip == '0' else strip
        add_word = '' if add_word == '0' else add_word
        cont_flags = [f for f in re.split(r'[,X]', cont) if f.isdigit()]
        tbl = sfx if kind == 'SFX' else pfx
        try:
            rx = re.compile((cond + '$') if kind == 'SFX' else ('^' + cond))
        except re.error:
            continue
        tbl.setdefault(flag, []).append((strip, add_word, rx, cont_flags))
out = set()
def apply_pfx(w, flags):
    for f in flags:
        for strip, add, rx, _ in pfx.get(f, []):
            if rx.search(w) and w.startswith(strip):
                out.add(add + w[len(strip):])
lines = open(dic_path, encoding='utf-8').read().splitlines()[1:]
for line in lines:
    line = line.strip()
    if not line: continue
    word, _, fl = line.partition('/')
    flags = [f for f in re.split(r'[,X]', fl) if f.isdigit()]
    out.add(word)
    apply_pfx(word, flags)
    for f in flags:
        for strip, add, rx, cont in sfx.get(f, []):
            if rx.search(word) and word.endswith(strip):
                w2 = word[:len(word) - len(strip)] + add
                out.add(w2)
                apply_pfx(w2, cont)
for w in sorted(out):
    print(unicodedata.normalize('NFC', w))
