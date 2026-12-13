import csv
import io
import json
from pathlib import Path
from fpdf import FPDF
from fpdf.enums import XPos, YPos

from .config import SPORTS_CONFIG
from .models import AnalysisSession


def _find_unicode_font() -> tuple[str | None, str | None]:
    candidates = [
        (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\segoeuib.ttf"),
        (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\arialbd.ttf"),
        (r"C:\Windows\Fonts\calibri.ttf", r"C:\Windows\Fonts\calibrib.ttf"),
        (r"C:\Windows\Fonts\DejaVuSans.ttf", r"C:\Windows\Fonts\DejaVuSans-Bold.ttf"),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
    ]
    for reg, bold in candidates:
        if Path(reg).exists():
            return reg, bold if Path(bold).exists() else reg
    return None, None


def _ascii_fallback(text: str) -> str:
    replacements = str.maketrans("ğüşöçıİĞÜŞÖÇ—–·", "gusociIGUSOC--.")
    return text.translate(replacements)


def generate_session_pdf(session: AnalysisSession, athlete_name: str) -> bytes:
    sport = SPORTS_CONFIG.get(session.sport_id, {"name": session.sport_id, "subtitle": "analiz"})
    joint_averages = json.loads(session.joint_averages_json)
    shap_items = json.loads(session.shap_contributions_json)
    actions = json.loads(session.coaching_actions_json)
    filter_cmp = json.loads(session.filter_comparison_json)
    shot_win = json.loads(session.shot_window_json)

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    reg_font, bold_font = _find_unicode_font()
    use_unicode = reg_font is not None
    font_family = "MizanFont" if use_unicode else "Helvetica"

    if use_unicode and reg_font:
        pdf.add_font(font_family, "", reg_font)
        pdf.add_font(font_family, "B", bold_font or reg_font)

    def t(val: str) -> str:
        return val if use_unicode else _ascii_fallback(val)

    # Dark header band matching MIZAN brand
    pdf.set_fill_color(12, 14, 20)
    pdf.rect(0, 0, 210, 34, style="F")
    pdf.set_fill_color(211, 250, 60)
    pdf.rect(12, 9, 4, 16, style="F")

    pdf.set_xy(20, 9)
    pdf.set_text_color(244, 245, 248)
    pdf.set_font(font_family, "B", 18)
    pdf.cell(0, 8, t("MİZAN · Biyomekanik Hareket Analiz Raporu"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_xy(20, 18)
    pdf.set_text_color(211, 250, 60)
    pdf.set_font(font_family, "", 10)
    created_str = session.created_at.strftime("%d.%m.%Y %H:%M") if session.created_at else "-"
    pdf.cell(0, 6, t(f"{sport['name']} ({sport['subtitle']}) · Sporcu: {athlete_name} · Tarih: {created_str}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_xy(pdf.l_margin, 42)
    pdf.set_text_color(25, 30, 40)

    # Summary KPI row
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, t("1. Özet Skorlar ve Seans Bilgileri"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "", 10)
    pdf.set_fill_color(242, 244, 248)

    kpis = [
        ("Uyum Skoru", f"{session.uyum_skoru:.1f} / 100"),
        ("Çözülme Riski", f"%{session.cozulme_riski:.1f}"),
        ("Referans Tipi", "Kişisel İmza" if session.reference_type == "kisisel" else "Standart İdeal"),
        ("Tekrar / Set", f"{session.reps_completed} tekrar · {session.sets_completed} set"),
        ("DTW Mesafesi", f"{session.dtw_distance:.2f}"),
        ("Atış Penceresi", f"Kare {shot_win.get('start_frame', 0)} - {shot_win.get('end_frame', 0)} ({shot_win.get('total_frames', 0)} kare)"),
    ]
    for i in range(0, len(kpis), 2):
        k1, v1 = kpis[i]
        k2, v2 = kpis[i + 1]
        pdf.cell(45, 7, t(k1), border=1, fill=True)
        pdf.cell(48, 7, t(v1), border=1)
        pdf.cell(45, 7, t(k2), border=1, fill=True)
        pdf.cell(52, 7, t(v2), border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(5)
    # Joint table
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, t("2. Eklem Açıları ve Hedef Aralık Kıyaslaması"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "B", 9.5)
    pdf.set_fill_color(230, 234, 240)
    pdf.cell(45, 7, t("Eklem"), border=1, fill=True)
    pdf.cell(35, 7, t("Ölçülen"), border=1, fill=True)
    pdf.cell(45, 7, t("Hedef (±Tolerans)"), border=1, fill=True)
    pdf.cell(30, 7, t("Fark"), border=1, fill=True)
    pdf.cell(35, 7, t("Durum"), border=1, fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_font(font_family, "", 9.5)
    for j in joint_averages.values():
        status_txt = "Hedef Bandında" if j["in_band"] else "Sapma Var"
        pdf.cell(45, 7, t(str(j["label"])), border=1)
        pdf.cell(35, 7, t(f"{j['measured']}°"), border=1)
        pdf.cell(45, 7, t(f"{j['ideal']}° ±{j['tolerance']}°"), border=1)
        pdf.cell(30, 7, t(f"{j['signed_diff']:+.1f}°"), border=1)
        pdf.cell(35, 7, t(status_txt), border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(5)
    # SHAP Explainability
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, t("3. Açıklanabilir Yapay Zeka (SHAP) Pay Dağılımı"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "", 9.5)
    for item in shap_items:
        pdf.cell(95, 6.5, t(f"• {item['label']}"), border=0)
        pdf.cell(35, 6.5, t(f"%{item['share_pct']:.1f} etki"), border=0)
        pdf.cell(60, 6.5, t(f"(Sapma: {item['deviation']}°)"), border=0, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(4)
    # Filter Comparison
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, t("4. Sinyal Pürüzsüzleştirme Filtre Kıyaslaması"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "B", 9.5)
    pdf.cell(75, 7, t("Filtre Yöntemi"), border=1, fill=True)
    pdf.cell(45, 7, t("Titreşim Azaltma"), border=1, fill=True)
    pdf.cell(35, 7, t("Sapma (RMSE)"), border=1, fill=True)
    pdf.cell(35, 7, t("Gecikme"), border=1, fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "", 9.5)
    for f_info in filter_cmp.get("metrics", {}).values():
        pdf.cell(75, 6.5, t(str(f_info["name"])), border=1)
        pdf.cell(45, 6.5, t(f"%{f_info['jitter_reduction_pct']}"), border=1)
        pdf.cell(35, 6.5, t(f"{f_info['rmse_deg']}°"), border=1)
        pdf.cell(35, 6.5, t(f"{f_info['lag_ms']} ms"), border=1, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(5)
    # Turkish Coaching summary
    pdf.set_x(pdf.l_margin)
    pdf.set_font(font_family, "B", 12)
    pdf.cell(0, 8, t("5. Koç Değerlendirmesi ve Sonraki Adım Önerileri"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(font_family, "", 10)
    pdf.set_x(pdf.l_margin)
    pdf.multi_cell(pdf.epw, 6, t(session.coaching_summary), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)
    for idx, act in enumerate(actions, start=1):
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, 6, t(f"{idx}. {act}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    raw_bytes = pdf.output()
    return bytes(raw_bytes)


def generate_session_csv(session: AnalysisSession) -> str:
    curves = json.loads(session.curves_json)
    filter_cmp = json.loads(session.filter_comparison_json)
    filter_series = filter_cmp.get("series", {})

    output = io.StringIO()
    writer = csv.writer(output, delimiter=";")

    joint_keys = list(curves.keys())
    headers = ["Faz_Yuzde"]
    for k in joint_keys:
        headers.extend([f"{k}_olculen", f"{k}_referans", f"{k}_koridor_alt", f"{k}_koridor_ust", f"{k}_ham"])
    headers.extend(["ana_eklem_ham", "ana_eklem_tek_euro", "ana_eklem_butterworth", "ana_eklem_hareketli_ort"])
    writer.writerow(headers)

    num_pts = len(curves[joint_keys[0]]) if joint_keys else 0
    for i in range(num_pts):
        phase = curves[joint_keys[0]][i]["phase"]
        row = [phase]
        for k in joint_keys:
            pt = curves[k][i]
            row.extend([pt["measured"], pt["reference"], pt["corridor_low"], pt["corridor_high"], pt["raw"]])
        row.extend([
            filter_series.get("raw", [0] * num_pts)[i],
            filter_series.get("one_euro", [0] * num_pts)[i],
            filter_series.get("butterworth", [0] * num_pts)[i],
            filter_series.get("moving_avg", [0] * num_pts)[i],
        ])
        writer.writerow(row)

    # UTF-8 BOM for clean Turkish display in Microsoft Excel
    return "\ufeff" + output.getvalue()
