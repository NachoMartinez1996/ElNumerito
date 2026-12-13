#!/usr/bin/env python3
"""Control estático PWA; sin dependencias ni conexiones externas."""
import json, re, sys, subprocess, os
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]
errors = []
warnings = []
def require(ok, msg):
    if not ok:
        errors.append(msg)
def local_file(value, base=ROOT):
    u=urlsplit(value)
    if u.scheme or u.netloc or u.path.startswith('/'):
        return None
    return (base / unquote(u.path)).resolve()
class Page(HTMLParser):
    def __init__(self):
        super().__init__(); self.manifest=None; self.text=[]; self.ignore=0
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='link' and 'manifest' in (a.get('rel') or '').split(): self.manifest=a.get('href')
        if tag in ('script','style'): self.ignore+=1
    def handle_endtag(self, tag):
        if tag in ('script','style'): self.ignore=max(0,self.ignore-1)
    def handle_data(self, data):
        if not self.ignore: self.text.append(data)
p=Page()
p.feed((ROOT/'index.html').read_text(encoding='utf-8-sig'))
manifest=local_file(p.manifest or '')
require(bool(p.manifest and manifest and manifest.is_file()),'Manifest local no encontrado')
if manifest and manifest.is_file():
    try:
        m=json.loads(manifest.read_text(encoding='utf-8-sig'))
        require(bool(m.get('name') or m.get('short_name')), 'Manifest sin nombre')
        require(m.get('display') in ('standalone','fullscreen','minimal-ui','window-controls-overlay'),'Manifest sin modo de aplicación')
        require(bool(m.get('icons')), 'Manifest sin iconos')
        for icon in m.get('icons',[]):
            f=local_file(icon.get('src',''),manifest.parent)
            require(bool(f and f.is_file()),'Icono local inexistente: '+str(icon.get('src')))
        start=local_file(m.get('start_url','./'),manifest.parent)
        require(bool(start and (start.is_file() or (start/'index.html').is_file())), 'start_url local no encontrado')
    except (ValueError, TypeError, AttributeError) as e: errors.append('Manifest inválido: '+str(e))
sw=next((ROOT/n for n in ('sw.js','service-worker.js') if (ROOT/n).is_file()),None)
require(sw is not None,'Service worker inexistente')
if sw:
    source=sw.read_text(encoding='utf-8-sig')
    def metadata(s):
        match=re.search(r'\{["\x27]type["\x27]\s*:\s*["\x27]PWA_RELEASE_NOTES["\x27][^}]*\}',s)
        return json.loads(match.group()) if match else {}
    try:
        notes=metadata(source)
        version=notes.get('version','')
        require(isinstance(version,str) and bool(version),'Sin versión en novedades')
        require(isinstance(notes.get('notes'),str) and bool(notes['notes'].strip()),'Sin resumen de novedades')
        require('PWA_GET_RELEASE_NOTES' in source,'Worker no responde a novedades')
        declarations='\n'.join(source.splitlines()[:6])
        require(bool(version and re.search(r'(?<![\d.])'+re.escape(version)+r'(?![\d.])',declarations)), 'Versión de caché y novedades no coinciden')
        visible=' '.join(p.text)
        require(bool(version and re.search(r'(?i)(?:versi[oó]n\s+|(?:^|[\s·])v)'+re.escape(version)+r'(?![\d.])',visible)), 'Versión visible y novedades no coinciden')
        base=os.environ.get('PWA_BASE','')
        if re.fullmatch(r'[0-9a-f]{40,64}',base) and set(base)!={'0'}:
            old=subprocess.run(['git','show',base+':'+sw.name],cwd=ROOT,capture_output=True,text=True)
            if old.returncode==0:
                prev=metadata(old.stdout)
                if prev and prev.get('version')!=version:
                    require(prev.get('notes')!=notes.get('notes'),'Cambió la versión sin renovar el resumen de novedades')
    except (ValueError, TypeError, AttributeError) as e: errors.append('Metadatos de novedades inválidos: '+str(e))
    # Reconocer listas literales habituales; los recursos externos/dinámicos se prueban en navegador.
    for arr in re.finditer(r'\b(?:const|let)\s+(?:ASSETS|APP_SHELL|FILES|SHELL|CORE|shellFiles|archivosShellCore)\s*=\s*\[([^\]]*)\]',source,re.S):
        for path in re.findall(r'["\x27]([^"\x27\n]+)["\x27]',arr.group(1)):
            if not re.search(r'\.(?:html|css|js|mjs|json|webmanifest|svg|png|webp|ico|woff2?|gif)(?:\?|$)',path,re.I): continue
            f=local_file(path)
            if f is not None: require(f.is_file(),'Recurso offline inexistente: '+path)
for w in warnings: print('AVISO:',w)
for e in errors: print('ERROR:',e,file=sys.stderr)
if errors: sys.exit(1)
print('Control estático PWA correcto; quedan pruebas funcionales de navegador.')
