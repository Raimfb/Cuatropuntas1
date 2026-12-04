"""
scripts/extract_leads_zoho.py
Extracción y consolidación automática de leads desde la bandeja de entrada de Zoho Mail
Constructora Cuatropuntas SpA
"""

import os
import sys
import re
import csv
import json
import imaplib
import email
from email.header import decode_header
from datetime import datetime
from html.parser import HTMLParser

class HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.result = []

    def handle_data(self, d):
        self.result.append(d)

    def get_text(self):
        return ''.join(self.result)

def strip_tags(html):
    s = HTMLTextExtractor()
    s.feed(html)
    return s.get_text()

def decode_mime_words(s):
    if not s:
        return ""
    decoded_fragments = decode_header(s)
    res = []
    for frag, enc in decoded_fragments:
        if isinstance(frag, bytes):
            try:
                res.append(frag.decode(enc or 'utf-8', errors='replace'))
            except:
                res.append(frag.decode('latin-1', errors='replace'))
        else:
            res.append(str(frag))
    return "".join(res)

def parse_lead_from_email(subject, html_content, date_str):
    lead = {
        "fecha": date_str,
        "asunto": subject,
        "nombre": "",
        "email": "",
        "telefono": "",
        "tipo_proyecto": "",
        "area_m2": "",
        "pisos": "",
        "sistema": "",
        "terminaciones": "",
        "comuna": "",
        "estado_dom": "",
        "rango_uf": "",
        "espacios_remodelar": ""
    }

    # Intentar extraer desde tabla HTML
    # Formato: <td>Nombre:</td><td>...</td>
    patterns = {
        "nombre": r"Nombre:.*?</td>\s*<td[^>]*>(.*?)</td>",
        "email": r"Email:.*?</td>\s*<td[^>]*>.*?mailto:([^\"'>\s]+)",
        "telefono": r"Tel[ée]fono:.*?</td>\s*<td[^>]*>.*?tel:([^\"'>\s]+)",
        "terminaciones": r"Terminaciones:.*?</td>\s*<td[^>]*>(.*?)</td>",
        "comuna": r"Ubicaci[oó]n:.*?</td>\s*<td[^>]*>(.*?)</td>",
        "estado_dom": r"Estado DOM.*?</td>\s*<td[^>]*>(.*?)</td>",
        "rango_uf": r"Rango UF:.*?</td>\s*<td[^>]*>(.*?)</td>",
        "espacios_remodelar": r"Recintos Remodelar:.*?</td>\s*<td[^>]*>(.*?)</td>"
    }

    for key, pat in patterns.items():
        m = re.search(pat, html_content, re.IGNORECASE | re.DOTALL)
        if m:
            val = strip_tags(m.group(1)).strip()
            # Limpiar entidades o dobles espacios
            val = re.sub(r'\s+', ' ', val)
            lead[key] = val

    # Extraer Proyecto y m2
    # Formato: Proyecto:</td><td><strong>Casas Nuevas Llave en Mano</strong> (120 m², 1 piso, Metalcom Estructural)
    proj_match = re.search(r"Proyecto:.*?</td>\s*<td[^>]*>(.*?)</td>", html_content, re.IGNORECASE | re.DOTALL)
    if proj_match:
        raw_proj = strip_tags(proj_match.group(1)).strip()
        lead["tipo_proyecto"] = raw_proj
        # Buscar m2
        m2_m = re.search(r"(\d+)\s*m²", raw_proj)
        if m2_m:
            lead["area_m2"] = m2_m.group(1)
        # Buscar pisos
        p_m = re.search(r"(\d+)\s*piso", raw_proj)
        if p_m:
            lead["pisos"] = p_m.group(1)

    # Fallback si era texto plano o no capturó email/telefono
    if not lead["email"]:
        em = re.search(r"[\w\.-]+@[\w\.-]+\.\w+", html_content)
        if em:
            lead["email"] = em.group(0)

    if not lead["telefono"]:
        tel = re.search(r"(\+?56\s?9\s?\d{4}\s?\d{4}|9\d{8})", html_content)
        if tel:
            lead["telefono"] = tel.group(0).replace(" ", "")

    if not lead["nombre"]:
        # Extraer desde asunto: "NUEVA COTIZACIÓN WEB: Nombre Apellido (...)"
        sub_m = re.search(r"NUEVA COTIZACI[ÓO]N WEB:\s*([^(]+)", subject, re.IGNORECASE)
        if sub_m:
            lead["nombre"] = sub_m.group(1).strip()

    return lead

def load_env_file(filepath):
    if not os.path.exists(filepath):
        return
    with open(filepath, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            if '=' in line:
                k, v = line.split('=', 1)
                v = v.strip().strip('"').strip("'")
                if k not in os.environ or not os.environ[k]:
                    os.environ[k] = v

def main():
    # Cargar .env.local y .env
    load_env_file('.env.local')
    load_env_file('.env')
    load_env_file('.vercel/.env.production.local')

    user = os.environ.get("ZOHO_USER", "contacto@cuatropuntas.com")
    password = os.environ.get("ZOHO_PASS")

    if not password and len(sys.argv) > 1:
        password = sys.argv[1]

    if not password:
        print("\n" + "="*70)
        print("⚠️  ZOHO_PASS NO DETECTADA EN ENTORNO LOCAL")
        print("="*70)
        print("Para que el script pueda descargar automáticamente tus leads de Zoho:")
        print("1. Pasa la contraseña de aplicación de Zoho como argumento:")
        print("   python scripts/extract_leads_zoho.py TU_ZOHO_PASS")
        print("2. O agrégala temporalmente a tu archivo .env:")
        print("   ZOHO_PASS=tu_clave_de_aplicacion_zoho")
        print("="*70 + "\n")
        return

    print(f"📡 Conectando a Zoho Mail IMAP (imap.zoho.com:993) como {user}...")
    try:
        mail = imaplib.IMAP4_SSL("imap.zoho.com", 993)
        mail.login(user, password)
        print("✅ Autenticación exitosa en Zoho Mail.")
    except Exception as e:
        print(f"❌ Error al autenticar en Zoho: {e}")
        return

    mail.select("INBOX")

    # Buscar correos con asunto de cotización
    print("🔍 Buscando correos de cotizaciones web...")
    # Búsqueda amplia
    status, data = mail.search(None, '(OR (SUBJECT "COTIZACION") (SUBJECT "COTIZACIÓN"))')
    if status != 'OK' or not data[0]:
        # Búsqueda alternativa
        status, data = mail.search(None, 'ALL')

    mail_ids = data[0].split()
    print(f"📥 Total de correos encontrados para inspección: {len(mail_ids)}")

    leads = []
    seen_emails = set()

    for m_id in reversed(mail_ids):
        status, msg_data = mail.fetch(m_id, '(RFC822)')
        if status != 'OK':
            continue

        for response_part in msg_data:
            if isinstance(response_part, tuple):
                msg = email.message_from_bytes(response_part[1])
                raw_subject = msg.get("Subject", "")
                subject = decode_mime_words(raw_subject)

                # Filtrar solo si es una cotización web de Cuatropuntas
                if "COTIZACI" not in subject.upper():
                    continue

                date_str = msg.get("Date", "")

                body = ""
                if msg.is_multipart():
                    for part in msg.walk():
                        content_type = part.get_content_type()
                        content_disposition = str(part.get("Content-Disposition"))
                        if "attachment" not in content_disposition:
                            if content_type == "text/html":
                                body = part.get_payload(decode=True).decode(part.get_content_charset() or 'utf-8', errors='replace')
                                break
                            elif content_type == "text/plain" and not body:
                                body = part.get_payload(decode=True).decode(part.get_content_charset() or 'utf-8', errors='replace')
                else:
                    body = msg.get_payload(decode=True).decode(msg.get_content_charset() or 'utf-8', errors='replace')

                lead_data = parse_lead_from_email(subject, body, date_str)
                
                # Validar que tenga al menos email o telefono
                lead_email = (lead_data["email"] or "").lower().strip()
                if not lead_email and not lead_data["telefono"]:
                    continue

                # Evitar duplicados (quedarse con la más reciente si ya vimos el email)
                if lead_email and lead_email in seen_emails:
                    continue
                if lead_email:
                    seen_emails.add(lead_email)

                leads.append(lead_data)

    print(f"\n🎉 ¡Extracción completada! Se identificaron {len(leads)} prospectos únicos.")

    # Guardar en CSV
    csv_filename = "leads_cotizaciones.csv"
    fieldnames = [
        "fecha", "nombre", "email", "telefono", "tipo_proyecto", 
        "area_m2", "pisos", "sistema", "terminaciones", "comuna", 
        "estado_dom", "rango_uf", "espacios_remodelar"
    ]

    with open(csv_filename, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for l in leads:
            writer.writerow(l)

    print(f"💾 Archivo guardado con éxito: {csv_filename}")

    # Guardar en JSON
    json_filename = "leads_cotizaciones.json"
    with open(json_filename, "w", encoding="utf-8") as f:
        json.dump(leads, f, ensure_ascii=False, indent=2)

    print(f"💾 Archivo JSON guardado con éxito: {json_filename}\n")

    # Resumen Estadístico
    comunas = {}
    dom_status = {}
    proyectos = {}

    for l in leads:
        c = l["comuna"] or "No especificada"
        comunas[c] = comunas.get(c, 0) + 1

        dom = l["estado_dom"] or "No especificado"
        dom_status[dom] = dom_status.get(dom, 0) + 1

        proj = l["tipo_proyecto"].split('(')[0].strip() or "Otros"
        proyectos[proj] = proyectos.get(proj, 0) + 1

    print("📊 RESUMEN EJECUTIVO DE PROSPECTOS:")
    print("-----------------------------------")
    print(f"• Total Leads Únicos: {len(leads)}")
    print("\n🏗️  Por Tipo de Proyecto:")
    for k, v in proyectos.items():
        print(f"   - {k}: {v}")

    print("\n🏛️  Por Estado DOM / Permisos:")
    for k, v in dom_status.items():
        print(f"   - {k}: {v}")

    print("\n📍 Top Comunas:")
    for k, v in sorted(comunas.items(), key=lambda x: x[1], reverse=True)[:5]:
        print(f"   - {k}: {v}")

if __name__ == "__main__":
    main()
