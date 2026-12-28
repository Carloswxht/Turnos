# v0.76 · Lista de municipios para el clima (js/clima.js): del código postal o el nombre al código del INE que usa AEMET.
# Uso: python3 herramientas/municipios.py codigos_postales_municipios.csv municipios.json
#   (github.com/inigoflores/ds-codigos-postales-ine-es y github.com/codeforspain/ds-organizacion-administrativa; fuente: INE)
# Escribe datos/municipios/PP.json (por provincia: código postal → [municipios]) y datos/municipios/nombres.json (nombre → municipio).
import csv, json, os, re, sys, unicodedata
SAL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'datos', 'municipios')
def llano(s):
    s = unicodedata.normalize('NFD', s.lower()); s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", ' ', s).strip()
def formas(nombre):
    out = []
    for parte in [nombre] + nombre.split('/'):
        m = re.match(r"^(.*), ([^,]+)$", parte.strip())
        out += [m[2] + ' ' + m[1], m[1]] if m else [parte]
    return [llano(x) for x in out]
muni = {m['municipio_id']: m['nombre'] for m in json.load(open(sys.argv[2]))}
cp = {}
for f in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    c, i = f['codigo_postal'], f['municipio_id']
    if c[:2] == i[:2] and i in muni and i not in cp.setdefault(c[:2], {}).setdefault(c, []): cp[c[:2]][c].append(i)
exacto, otro = {}, {}
for i, n in muni.items():
    fs = formas(n); exacto.setdefault(fs[0], set()).add(i)
    for x in fs[1:]: otro.setdefault(x, set()).add(i)
nombres = {k: min(v) for k, v in exacto.items() if len(v) == 1}
for k, v in otro.items():
    if k not in exacto and len(v) == 1: nombres[k] = min(v)
os.makedirs(SAL, exist_ok=True)
def escribe(n, d): json.dump(d, open(os.path.join(SAL, n), 'w'), separators=(',', ':'), sort_keys=True, ensure_ascii=True)
for p, d in cp.items(): escribe(p + '.json', d)
escribe('nombres.json', nombres)
print(len(cp), 'provincias', sum(map(len, cp.values())), 'códigos postales', len(nombres), 'nombres', len(muni), 'municipios')
