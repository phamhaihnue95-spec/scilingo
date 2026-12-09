"""Extract structured Grade 7 bilingual lessons from data/KHTN7_Sach_song_ngu_Thiet_ke_moi.docx.

Produces:
  1. data/khtn7_bilingual_lessons.json — full bilingual textbook content, 45 practice items/lesson,
     answer keys, marking guidance, STEM tasks, and curated external links.
  2. data/khtn7_kntt_curriculum.json — official 42-lesson KNTT Grade 7 curriculum tree (11 chapters)
     with merged IUPAC/SI/IPA glossary terms, cross-disciplinary links (CV 5208), and bilingual
     lesson summaries.
"""

from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DOCX_PATH = ROOT / "data" / "KHTN7_Sach_song_ngu_Thiet_ke_moi.docx"
OUT_BOOK_PATH = ROOT / "data" / "khtn7_bilingual_lessons.json"
OUT_CURRICULUM_PATH = ROOT / "data" / "khtn7_kntt_curriculum.json"
RULES_PATH = ROOT / "data" / "terminology_rules.json"

NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
W_VAL = f"{{{NS['w']}}}val"
R_ID = f"{{{NS['r']}}}id"

BLOCKED_URL_SUBSTRINGS = ("chatgpt.com/library",)

# Official KNTT Grade 7 chapter mapping (11 chapters, 42 lessons)
CHAPTER_META: dict[int, dict[str, str]] = {
    1: {
        "code": "CHUONG_I",
        "title_vi": "Chương I. Mở đầu",
        "title_en": "Chapter I. Scientific Inquiry Skills",
        "discipline": "general_lab",
    },
    2: {
        "code": "CHUONG_II",
        "title_vi": "Chương II. Nguyên tử. Bảng tuần hoàn các nguyên tố hóa học",
        "title_en": "Chapter II. Atoms and the Periodic Table (IUPAC)",
        "discipline": "chemistry",
    },
    3: {
        "code": "CHUONG_III",
        "title_vi": "Chương III. Phân tử. Liên kết hóa học",
        "title_en": "Chapter III. Molecules and Chemical Bonding",
        "discipline": "chemistry",
    },
    4: {
        "code": "CHUONG_IV",
        "title_vi": "Chương IV. Tốc độ",
        "title_en": "Chapter IV. Speed of Motion (SI)",
        "discipline": "physics",
    },
    5: {
        "code": "CHUONG_V",
        "title_vi": "Chương V. Âm thanh",
        "title_en": "Chapter V. Sound Waves",
        "discipline": "physics",
    },
    6: {
        "code": "CHUONG_VI",
        "title_vi": "Chương VI. Ánh sáng",
        "title_en": "Chapter VI. Light and Reflection",
        "discipline": "physics",
    },
    7: {
        "code": "CHUONG_VII",
        "title_vi": "Chương VII. Từ",
        "title_en": "Chapter VII. Magnetism and Electromagnets",
        "discipline": "physics",
    },
    8: {
        "code": "CHUONG_VIII",
        "title_vi": "Chương VIII. Trao đổi chất và chuyển hóa năng lượng ở sinh vật",
        "title_en": "Chapter VIII. Metabolism and Energy Conversion in Organisms",
        "discipline": "biology",
    },
    9: {
        "code": "CHUONG_IX",
        "title_vi": "Chương IX. Cảm ứng ở sinh vật",
        "title_en": "Chapter IX. Sensitivity, Tropisms and Behaviour",
        "discipline": "biology",
    },
    10: {
        "code": "CHUONG_X",
        "title_vi": "Chương X. Sinh trưởng và phát triển ở sinh vật",
        "title_en": "Chapter X. Growth and Development in Organisms",
        "discipline": "biology",
    },
    11: {
        "code": "CHUONG_XI",
        "title_vi": "Chương XI. Sinh sản ở sinh vật và Cơ thể là thể thống nhất",
        "title_en": "Chapter XI. Reproduction and Integration of the Organism",
        "discipline": "biology",
    },
}

PRACTICAL_LESSONS = {9, 20, 24, 27, 32, 35, 38}

# IPA + optional SI/IUPAC symbol/note dictionary for new Grade 7 bilingual terms
TERM_METADATA: dict[str, tuple[str, str, str]] = {
    "prediction": ("/prɪˈdɪk.ʃən/", "", ""),
    "measurement": ("/ˈmeʒ.ə.mənt/", "", ""),
    "conclusion": ("/kənˈkluː.ʒən/", "", ""),
    "element box": ("/ˈel.ɪ.mənt bɒks/", "", "Ô nguyên tố trong bảng tuần hoàn"),
    "molecular mass": ("/məˈlek.jə.lər mæs/", "amu", ""),
    "outer-shell electron": ("/ˌaʊ.tə.ʃel ɪˈlek.trɒn/", "e⁻", ""),
    "positive ion": ("/ˈpɒz.ə.tɪv ˈaɪ.ɒn/", "cation (+)", ""),
    "negative ion": ("/ˈneɡ.ə.tɪv ˈaɪ.ɒn/", "anion (−)", ""),
    "valency": ("/ˈveɪ.lən.si/", "", "Anh-Anh: Valency; Anh-Mỹ: Valence"),
    "subscript": ("/ˈsʌb.skrɪpt/", "", ""),
    "valency rule": ("/ˈveɪ.lən.si ruːl/", "a × x = b × y", ""),
    "distance travelled": ("/ˈdɪs.təns ˈtræv.əld/", "s (m, km)", ""),
    "travel time": ("/ˈtræv.əl taɪm/", "t (s, h)", ""),
    "metres per second": ("/ˈmiː.təz pɜː ˈsek.ənd/", "m/s", "Đơn vị chuẩn SI"),
    "kilometres per hour": ("/kɪˈlɒm.ɪ.təz pɜːr aʊər/", "km/h", "1 m/s = 3,6 km/h"),
    "light gate": ("/laɪt ɡeɪt/", "", ""),
    "repeated measurement": ("/rɪˈpiː.tɪd ˈmeʒ.ə.mənt/", "", ""),
    "time axis": ("/taɪm ˈæk.sɪs/", "Ot", ""),
    "distance axis": ("/ˈdɪs.təns ˈæk.sɪs/", "Os", ""),
    "coordinates": ("/kəʊˈɔː.dɪ.nəts/", "(t, s)", ""),
    "horizontal segment": ("/ˌhɒr.ɪˈzɒn.təl ˈseɡ.mənt/", "v = 0", ""),
    "gradient": ("/ˈɡreɪ.di.ənt/", "v = Δs/Δt", ""),
    "reaction distance": ("/riˈæk.ʃən ˈdɪs.təns/", "", ""),
    "stopping distance": ("/ˈstɒp.ɪŋ ˈdɪs.təns/", "", ""),
    "safe following distance": ("/seɪf ˈfɒl.əʊ.ɪŋ ˈdɪs.təns/", "", ""),
    "sound source": ("/saʊnd sɔːs/", "", ""),
    "medium for sound": ("/ˈmiː.di.əm fɔː saʊnd/", "", ""),
    "vacuum": ("/ˈvæk.juːm/", "", "Âm thanh không truyền qua chân không"),
    "sound reflection": ("/saʊnd rɪˈflek.ʃən/", "", ""),
    "noise source": ("/nɔɪz sɔːs/", "", ""),
    "sound barrier": ("/saʊnd ˈbær.i.ər/", "", ""),
    "light energy": ("/laɪt ˈen.ə.dʒi/", "", ""),
    "beam of light": ("/biːm əv laɪt/", "", ""),
    "image size": ("/ˈɪm.ɪdʒ saɪz/", "", ""),
    "backward extension": ("/ˈbæk.wəd ɪkˈsten.ʃən/", "", ""),
    "north pole": ("/nɔːθ pəʊl/", "N", ""),
    "attraction": ("/əˈtræk.ʃən/", "", ""),
    "repulsion": ("/rɪˈpʌl.ʃən/", "", ""),
    "compass needle": ("/ˈkʌm.pəs ˈniː.dəl/", "", ""),
    "magnetic field pattern": ("/mæɡˈnet.ɪk fiːld ˈpæt.ən/", "", ""),
    "earth’s magnetic field": ("/ɜːθs mæɡˈnet.ɪk fiːld/", "", ""),
    "iron core": ("/ˈaɪ.ən kɔːr/", "Fe", "Sắt (Iron) thuộc nhóm 13 nguyên tố ngoại lệ"),
    "closed circuit": ("/kləʊzd ˈsɜː.kɪt/", "", ""),
    "control variable": ("/kənˈtrəʊl ˈveə.ri.ə.bəl/", "", ""),
    "matter exchange": ("/ˈmæt.ər ɪksˈtʃeɪndʒ/", "", ""),
    "input material": ("/ˈɪn.pʊt məˈtɪə.ri.əl/", "", ""),
    "waste product": ("/weɪst ˈprɒd.ʌkt/", "", ""),
    "matter balance": ("/ˈmæt.ər ˈbæl.əns/", "", ""),
    "carbon dioxide concentration": ("/ˌkɑː.bən daɪˈɒk.saɪd ˌkɒn.sənˈtreɪ.ʃən/", "CO₂", ""),
    "water": ("/ˈwɔː.tər/", "H₂O", ""),
    "limiting factor": ("/ˈlɪm.ɪ.tɪŋ ˈfæk.tər/", "", ""),
    "control": ("/kənˈtrəʊl/", "", ""),
    "shaded region": ("/ˈʃeɪ.dɪd ˈriː.dʒən/", "", ""),
    "indirect evidence": ("/ˌɪn.daɪˈrekt ˈev.ɪ.dəns/", "", ""),
    "usable energy": ("/ˈjuː.zə.bəl ˈen.ə.dʒi/", "ATP", ""),
    "water content": ("/ˈwɔː.tər ˈkɒn.tent/", "", ""),
    "cold storage": ("/kəʊld ˈstɔː.rɪdʒ/", "", ""),
    "dry storage": ("/draɪ ˈstɔː.rɪdʒ/", "", ""),
    "carbon dioxide gas": ("/ˌkɑː.bən daɪˈɒk.saɪd ɡæs/", "CO₂", "Hợp chất dùng tên IUPAC tiếng Anh"),
    "heat release": ("/hiːt rɪˈliːs/", "", ""),
    "control sample": ("/kənˈtrəʊl ˈsɑːm.pəl/", "", ""),
    "time-series data": ("/ˈtaɪmˌsɪə.riːz ˈdeɪ.tə/", "", ""),
    "stoma": ("/ˈstəʊ.mə/", "", "Số nhiều: stomata"),
    "gills": ("/ɡɪlz/", "", ""),
    "minerals": ("/ˈmɪn.ər.əlz/", "", ""),
    "transport": ("/ˈtræn.spɔːt/", "", ""),
    "excretion": ("/ɪkˈskriː.ʃən/", "", ""),
    "water balance": ("/ˈwɔː.tər ˈbæl.əns/", "", ""),
    "tracer": ("/ˈtreɪ.sər/", "", ""),
    "condensation": ("/ˌkɒn.denˈseɪ.ʃən/", "", ""),
    "control bag": ("/kənˈtrəʊl bæɡ/", "", ""),
    "sensitivity and response": ("/ˌsen.səˈtɪv.ə.ti ənd rɪˈspɒns/", "", ""),
    "tropism": ("/ˈtrəʊ.pɪ.zəm/", "", ""),
    "innate behaviour": ("/ɪˈneɪt bɪˈheɪ.vjər/", "", ""),
    "learned behaviour": ("/lɜːnd bɪˈheɪ.vjər/", "", ""),
    "thigmotropism": ("/ˌθɪɡ.məˈtrəʊ.pɪ.zəm/", "", ""),
    "gravitropism": ("/ˌɡræv.ɪˈtrəʊ.pɪ.zəm/", "", ""),
    "training cue": ("/ˈtreɪ.nɪŋ kjuː/", "", ""),
    "light trap": ("/laɪt træp/", "", ""),
    "independent variable": ("/ˌɪn.dɪˈpen.dənt ˈveə.ri.ə.bəl/", "", ""),
    "dependent variable": ("/dɪˈpen.dənt ˈveə.ri.ə.bəl/", "", ""),
    "observation schedule": ("/ˌɒb.zəˈveɪ.ʃən ˈʃed.juːl/", "", ""),
    "evidence-based conclusion": ("/ˈev.ɪ.dəns.beɪst kənˈkluː.ʒən/", "", ""),
    "nutrition": ("/njuːˈtrɪʃ.ən/", "", ""),
    "suitable temperature": ("/ˈsuː.tə.bəl ˈtem.prə.tʃər/", "", ""),
    "growing season": ("/ˈɡrəʊ.ɪŋ ˈsiː.zən/", "", ""),
    "life-cycle-based pest control": ("/ˈlaɪfˌsaɪ.kəl.beɪst pest kənˈtrəʊl/", "", ""),
    "growth indicator": ("/ɡrəʊθ ˈɪn.dɪ.keɪ.tər/", "", ""),
    "developmental milestone": ("/dɪˌvel.əpˈmen.təl ˈmaɪl.stəʊn/", "", ""),
    "repeated measurements over time": ("/rɪˈpiː.tɪd ˈmeʒ.ə.mənts ˈəʊ.və taɪm/", "", ""),
    "germination percentage": ("/ˌdʒɜː.mɪˈneɪ.ʃən pəˈsen.tɪdʒ/", "%", ""),
    "binary fission": ("/ˌbaɪ.nə.ri ˈfɪʃ.ən/", "", ""),
    "budding": ("/ˈbʌd.ɪŋ/", "", ""),
    "vegetative reproduction": ("/ˈvedʒ.ɪ.tə.tɪv ˌriː.prəˈdʌk.ʃən/", "", ""),
    "fertilisation": ("/ˌfɜː.tɪ.laɪˈzeɪ.ʃən/", "", "Anh-Anh: Fertilisation; Anh-Mỹ: Fertilization"),
    "internal factor": ("/ɪnˈtɜː.nəl ˈfæk.tər/", "", ""),
    "environmental factor": ("/ɪnˌvaɪ.rənˈmen.təl ˈfæk.tər/", "", ""),
    "day length": ("/deɪ leŋθ/", "", ""),
    "supplementary pollination": ("/ˌsʌp.lɪˈmen.tər.i ˌpɒl.ɪˈneɪ.ʃən/", "", ""),
    "integration of the organism": ("/ˌɪn.tɪˈɡreɪ.ʃən əv ði ˈɔː.ɡən.ɪ.zəm/", "", ""),
}

# Normalize UK/US or trivial duplicate variants within the same lesson
CANONICAL_EQUIV: dict[str, str] = {
    "valency": "valence",
    "innate behaviour": "innate behavior",
    "learned behaviour": "learned behavior",
    "fertilisation": "fertilization",
    "carbon dioxide gas": "carbon dioxide",
    "control": "control group",
    "integration of the organism": "integration",
    "vegetative reproduction": "vegetative propagation",
}


def _text(elem: ET.Element) -> str:
    return "".join(t.text or "" for t in elem.findall(".//w:t", NS)).strip()


def _style(p: ET.Element) -> str:
    ps = p.find(".//w:pStyle", NS)
    return ps.attrib.get(W_VAL, "Normal") if ps is not None else "Normal"


def _split_bilingual(raw: str) -> tuple[str, str]:
    if "  /  " in raw:
        left, right = raw.split("  /  ", 1)
        return left.strip(), right.strip()
    if " / " in raw:
        left, right = raw.split(" / ", 1)
        return left.strip(), right.strip()
    return raw.strip(), raw.strip()


def _extract_resource_item(p: ET.Element, rels: dict[str, str]) -> dict[str, Any] | None:
    raw = _text(p)
    if not raw:
        return None
    url: str | None = None
    for hl in p.findall(".//w:hyperlink", NS):
        rid = hl.attrib.get(R_ID)
        if rid and rid in rels:
            candidate = rels[rid].strip()
            if candidate.startswith("http"):
                url = candidate
                break
    if url and any(bad in url for bad in BLOCKED_URL_SUBSTRINGS):
        return None
    label_vi, label_en = _split_bilingual(raw)
    return {
        "label_vi": label_vi,
        "label_en": label_en,
        "url": url,
    }


def _strip_number_prefix(text: str) -> tuple[int | None, str]:
    m = re.match(r"^(\d+)\.\s*(.+)$", text)
    if not m:
        return None, text
    return int(m.group(1)), m.group(2).strip()


def _pair_bilingual_paragraphs(items: list[tuple[str, str]]) -> list[dict[str, str]]:
    pairs: list[dict[str, str]] = []
    i = 0
    while i < len(items):
        st, txt = items[i]
        if st != "English":
            en_txt = ""
            if i + 1 < len(items) and items[i + 1][0] == "English":
                en_txt = items[i + 1][1]
                i += 2
            else:
                i += 1
            pairs.append({"vi": txt, "en": en_txt})
        else:
            pairs.append({"vi": "", "en": txt})
            i += 1
    return pairs


def _capitalize_term(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return cleaned
    if cleaned[0].isupper():
        return cleaned
    return cleaned[0].upper() + cleaned[1:]


def _parse_docx(docx_path: Path) -> dict[str, Any]:
    with zipfile.ZipFile(docx_path) as zf:
        rels_root = ET.fromstring(zf.read("word/_rels/document.xml.rels"))
        rels = {r.attrib["Id"]: r.attrib.get("Target", "") for r in rels_root}
        body = ET.fromstring(zf.read("word/document.xml")).find("w:body", NS)
        assert body is not None, "Missing w:body in docx"

    how_to_use_raw: list[tuple[str, str]] = []
    resources_intro_raw: list[tuple[str, str]] = []
    global_resources: list[dict[str, Any]] = []

    lessons_raw: dict[int, dict[str, Any]] = {}
    answer_keys_raw: dict[int, dict[str, list[tuple[str, str]]]] = {}

    mode = "cover"
    current_kicker = ""
    current_lesson_no: int | None = None
    current_h2 = ""
    current_h3 = ""
    ak_lesson_no: int | None = None
    ak_section = ""

    chapter_order: list[str] = []

    for child in body:
        tag = child.tag.split("}")[-1]
        if tag == "p":
            st = _style(child)
            txt = _text(child)
            if not txt:
                continue

            if st == "Kicker" and mode != "cover":
                current_kicker = txt
                continue

            if st == "Heading1":
                if txt.startswith("Hướng dẫn sử dụng"):
                    mode = "how_to_use"
                    current_lesson_no = None
                    continue
                if txt.startswith("Mục lục"):
                    mode = "toc"
                    current_lesson_no = None
                    continue
                if txt.startswith("Đáp án"):
                    mode = "answer_key"
                    current_lesson_no = None
                    ak_lesson_no = None
                    ak_section = ""
                    continue
                if txt.startswith("Nguồn học liệu"):
                    mode = "resources"
                    current_lesson_no = None
                    ak_lesson_no = None
                    continue

                m_lesson = re.match(r"^Bài\s+(\d+)\.\s*(.+)$", txt)
                if m_lesson:
                    mode = "lesson"
                    lno = int(m_lesson.group(1))
                    current_lesson_no = lno
                    current_h2 = "header"
                    current_h3 = ""
                    if current_kicker not in chapter_order:
                        chapter_order.append(current_kicker)
                    ch_no = chapter_order.index(current_kicker) + 1
                    kicker_vi, kicker_en = _split_bilingual(current_kicker)
                    lessons_raw[lno] = {
                        "lesson_no": lno,
                        "chapter_no": ch_no,
                        "kicker_vi": kicker_vi,
                        "kicker_en": kicker_en,
                        "title_vi": m_lesson.group(2).strip(),
                        "title_en": "",
                        "vocab_rows": [],
                        "core_raw": [],
                        "extension_raw": [],
                        "media_resources": [],
                        "mcq_instruction_raw": [],
                        "mcq_raw": [],
                        "tf_instruction_raw": [],
                        "tf_raw": [],
                        "short_data_title": ("", ""),
                        "short_data_raw": [],
                        "short_raw": [],
                        "extended_raw": [],
                        "stem_title": ("", ""),
                        "stem_raw": [],
                        "stem_worksheet_cols": [],
                        "reporting_title": ("", ""),
                        "reporting_raw": [],
                    }
                    continue

            if mode == "how_to_use":
                if st in ("Normal", "English"):
                    how_to_use_raw.append((st, txt))
                continue

            if mode == "resources":
                if st == "Smallprint":
                    res = _extract_resource_item(child, rels)
                    if res:
                        global_resources.append(res)
                elif st in ("Normal", "English"):
                    resources_intro_raw.append((st, txt))
                continue

            if mode == "answer_key":
                if st == "Heading2":
                    m_ak = re.match(r"^Bài\s+(\d+)\.", txt)
                    if m_ak:
                        ak_lesson_no = int(m_ak.group(1))
                        ak_section = ""
                        answer_keys_raw[ak_lesson_no] = {"A": [], "B": [], "C": [], "D": []}
                elif st == "Heading3" and ak_lesson_no is not None:
                    if txt.startswith("A."):
                        ak_section = "A"
                    elif txt.startswith("B."):
                        ak_section = "B"
                    elif txt.startswith("C."):
                        ak_section = "C"
                    elif txt.startswith("D."):
                        ak_section = "D"
                elif ak_lesson_no is not None and ak_section and st != "Tocline":
                    answer_keys_raw[ak_lesson_no][ak_section].append((st, txt))
                continue

            if mode == "lesson" and current_lesson_no is not None:
                L = lessons_raw[current_lesson_no]
                if st == "Tocline":
                    continue
                if current_h2 == "header" and st == "English":
                    L["title_en"] = re.sub(r"^Lesson\s+\d+\.\s*", "", txt).strip()
                    continue
                if st == "Heading2":
                    current_h2 = txt
                    current_h3 = ""
                    continue
                if st == "Heading3":
                    current_h3 = txt
                    if txt.startswith("Dữ kiện"):
                        L["short_data_title"] = _split_bilingual(txt)
                    elif txt.startswith("Nhiệm vụ"):
                        L["stem_title"] = _split_bilingual(txt)
                    elif txt.startswith("Cách báo cáo"):
                        L["reporting_title"] = _split_bilingual(txt)
                    continue

                if current_h2.startswith("02"):
                    if current_h3.startswith("Mở rộng"):
                        L["extension_raw"].append((st, txt))
                    elif current_h3.startswith("Video"):
                        res = _extract_resource_item(child, rels)
                        if res:
                            L["media_resources"].append(res)
                    else:
                        L["core_raw"].append((st, txt))
                elif current_h2.startswith("03"):
                    if current_h3.startswith("A."):
                        if st in ("Normal", "English") and not L["mcq_raw"]:
                            L["mcq_instruction_raw"].append((st, txt))
                        else:
                            L["mcq_raw"].append((st, txt))
                    elif current_h3.startswith("B."):
                        if st in ("Normal", "English") and not L["tf_raw"]:
                            L["tf_instruction_raw"].append((st, txt))
                        else:
                            L["tf_raw"].append((st, txt))
                    elif current_h3.startswith("Dữ kiện"):
                        L["short_data_raw"].append((st, txt))
                    elif current_h3.startswith("C."):
                        L["short_raw"].append((st, txt))
                    elif current_h3.startswith("D."):
                        L["extended_raw"].append((st, txt))
                elif current_h2.startswith("04"):
                    if current_h3.startswith("Cách báo cáo"):
                        L["reporting_raw"].append((st, txt))
                    else:
                        L["stem_raw"].append((st, txt))

        elif tag == "tbl" and mode == "lesson" and current_lesson_no is not None:
            L = lessons_raw[current_lesson_no]
            rows = child.findall("w:tr", NS)
            if current_h2.startswith("01") and len(rows) > 1:
                for tr in rows[1:]:
                    cells = [_text(tc) for tc in tr.findall("w:tc", NS)]
                    if len(cells) >= 2 and cells[0] and cells[1]:
                        L["vocab_rows"].append({"vi": cells[0], "en": cells[1]})
            elif current_h2.startswith("04") and rows:
                hdr_cells = [_text(tc) for tc in rows[0].findall("w:tc", NS)]
                L["stem_worksheet_cols"] = [
                    {"vi": vi, "en": en} for vi, en in (_split_bilingual(c) for c in hdr_cells if c)
                ]

    structured_lessons: list[dict[str, Any]] = []
    for lno in sorted(lessons_raw):
        L = lessons_raw[lno]
        ak = answer_keys_raw[lno]

        core_pairs = _pair_bilingual_paragraphs(L["core_raw"])
        overview_blocks: list[dict[str, str]] = []
        concept_cards: list[dict[str, str]] = []
        for idx, pair in enumerate(core_pairs):
            if idx == 0:
                overview_blocks.append(pair)
                continue
            m_vi = re.match(r"^([^.]{2,60})\.\s+(.+)$", pair["vi"])
            m_en = re.match(r"^([^.]{2,60})\.\s+(.+)$", pair["en"])
            if m_vi and m_en:
                concept_cards.append(
                    {
                        "term_vi": m_vi.group(1).strip(),
                        "term_en": m_en.group(1).strip(),
                        "explanation_vi": m_vi.group(2).strip(),
                        "explanation_en": m_en.group(2).strip(),
                    }
                )
            else:
                overview_blocks.append(pair)

        ak_a_text = " ".join(txt for _, txt in ak["A"])
        ak_a_map = {int(num): letter for num, letter in re.findall(r"(\d+)([A-D])", ak_a_text)}
        assert len(ak_a_map) == 20, f"Lesson {lno}: expected 20 MCQ answers, got {len(ak_a_map)}"

        mcq_items: list[dict[str, Any]] = []
        cur_q: dict[str, Any] | None = None
        for st, txt in L["mcq_raw"]:
            if st == "Question":
                if cur_q is not None:
                    mcq_items.append(cur_q)
                qno, q_vi = _strip_number_prefix(txt)
                assert qno is not None
                cur_q = {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": "",
                    "options": [],
                    "correct_label": ak_a_map[qno],
                }
            elif st == "English" and cur_q is not None and not cur_q["options"]:
                cur_q["question_en"] = txt
            elif st == "BilingualOption" and cur_q is not None:
                m_opt = re.match(r"^([A-D])\.\s*(.+)$", txt)
                assert m_opt
                opt_vi, opt_en = _split_bilingual(m_opt.group(2))
                cur_q["options"].append({"label": m_opt.group(1), "vi": opt_vi, "en": opt_en})
        if cur_q is not None:
            mcq_items.append(cur_q)
        assert len(mcq_items) == 20

        ak_b_pairs = _pair_bilingual_paragraphs(ak["B"])
        ak_b_map: dict[int, dict[str, Any]] = {}
        for pair in ak_b_pairs:
            qno, body_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            if body_vi.startswith("Đúng"):
                ak_b_map[qno] = {
                    "is_true": True,
                    "explanation_vi": "Nhận định đúng.",
                    "explanation_en": "True statement.",
                }
            else:
                corr_vi = re.sub(r"^Sai\.?\s*", "", body_vi).strip()
                corr_en = re.sub(r"^False\.?\s*", "", pair["en"]).strip()
                ak_b_map[qno] = {
                    "is_true": False,
                    "explanation_vi": corr_vi or body_vi,
                    "explanation_en": corr_en or pair["en"],
                }
        assert len(ak_b_map) == 10

        tf_items: list[dict[str, Any]] = []
        for pair in _pair_bilingual_paragraphs(L["tf_raw"]):
            qno, stmt_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            ans = ak_b_map[qno]
            tf_items.append(
                {
                    "no": qno,
                    "statement_vi": stmt_vi,
                    "statement_en": pair["en"],
                    "is_true": ans["is_true"],
                    "explanation_vi": ans["explanation_vi"],
                    "explanation_en": ans["explanation_en"],
                }
            )
        assert len(tf_items) == 10

        ak_c_pairs = _pair_bilingual_paragraphs(ak["C"])
        ak_c_map: dict[int, dict[str, str]] = {}
        for pair in ak_c_pairs:
            qno, ans_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            ak_c_map[qno] = {"answer_vi": ans_vi, "answer_en": pair["en"] or ans_vi}
        assert len(ak_c_map) == 10

        short_data_blocks: list[tuple[str, str]] = []
        short_q_blocks: list[tuple[str, str]] = []
        in_short_q = False
        for st, txt in [*L["short_data_raw"], *L["short_raw"]]:
            if st == "Question":
                in_short_q = True
            if in_short_q:
                short_q_blocks.append((st, txt))
            else:
                short_data_blocks.append((st, txt))

        short_items: list[dict[str, Any]] = []
        for pair in _pair_bilingual_paragraphs(short_q_blocks):
            qno, q_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            ans = ak_c_map[qno]
            short_items.append(
                {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": pair["en"],
                    "answer_vi": ans["answer_vi"],
                    "answer_en": ans["answer_en"],
                }
            )
        assert len(short_items) == 10

        ak_d_pairs = _pair_bilingual_paragraphs(ak["D"])
        ak_d_map: dict[int, dict[str, str]] = {}
        for pair in ak_d_pairs:
            qno, g_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            ak_d_map[qno] = {"guidance_vi": g_vi, "guidance_en": pair["en"]}
        assert len(ak_d_map) == 5

        ext_items: list[dict[str, Any]] = []
        for pair in _pair_bilingual_paragraphs(L["extended_raw"]):
            qno, q_vi = _strip_number_prefix(pair["vi"])
            assert qno is not None
            gd = ak_d_map[qno]
            ext_items.append(
                {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": pair["en"],
                    "guidance_vi": gd["guidance_vi"],
                    "guidance_en": gd["guidance_en"],
                }
            )
        assert len(ext_items) == 5

        mcq_instr = _pair_bilingual_paragraphs(L["mcq_instruction_raw"])
        tf_instr = _pair_bilingual_paragraphs(L["tf_instruction_raw"])

        structured_lessons.append(
            {
                "lesson_no": lno,
                "chapter_no": L["chapter_no"],
                "kicker_vi": L["kicker_vi"],
                "kicker_en": L["kicker_en"],
                "title_vi": L["title_vi"],
                "title_en": L["title_en"],
                "vocabulary": L["vocab_rows"],
                "core_knowledge": {
                    "overview": overview_blocks,
                    "concepts": concept_cards,
                    "extension": _pair_bilingual_paragraphs(L["extension_raw"]),
                    "media_resources": L["media_resources"],
                },
                "practice": {
                    "mcq_instruction": mcq_instr[0]
                    if mcq_instr
                    else {
                        "vi": "Khoanh một đáp án đúng cho mỗi câu.",
                        "en": "Choose one correct answer for each question.",
                    },
                    "mcq": mcq_items,
                    "true_false_instruction": tf_instr[0]
                    if tf_instr
                    else {
                        "vi": "Đánh dấu Đ hoặc S và sửa các nhận định sai.",
                        "en": "Mark T or F and correct the false statements.",
                    },
                    "true_false": tf_items,
                    "short_answer_data": {
                        "title_vi": L["short_data_title"][0],
                        "title_en": L["short_data_title"][1],
                        "paragraphs": _pair_bilingual_paragraphs(short_data_blocks),
                    },
                    "short_answer": short_items,
                    "extended_response": ext_items,
                },
                "stem": {
                    "title_vi": L["stem_title"][0],
                    "title_en": L["stem_title"][1],
                    "paragraphs": _pair_bilingual_paragraphs(L["stem_raw"]),
                    "worksheet_columns": L["stem_worksheet_cols"],
                    "reporting_frame": {
                        "title_vi": L["reporting_title"][0],
                        "title_en": L["reporting_title"][1],
                        "paragraphs": _pair_bilingual_paragraphs(L["reporting_raw"]),
                    },
                },
            }
        )

    assert len(structured_lessons) == 42
    return {
        "metadata": {
            "grade": 7,
            "textbook_series": "Kết nối tri thức với cuộc sống",
            "title_vi": "Khoa học tự nhiên 7 — Sách học tập & Thực hành Song ngữ",
            "title_en": "Grade 7 Natural Science — Bilingual Teaching & Practice",
            "source_file": "data/KHTN7_Sach_song_ngu_Thiet_ke_moi.docx",
            "total_lessons": len(structured_lessons),
            "questions_per_lesson": 45,
            "total_questions": len(structured_lessons) * 45,
        },
        "how_to_use": _pair_bilingual_paragraphs(how_to_use_raw),
        "resources_intro": _pair_bilingual_paragraphs(resources_intro_raw),
        "resources": global_resources,
        "lessons": structured_lessons,
    }


def _load_known_ipa_lookup() -> dict[str, tuple[str, str, str]]:
    lookup: dict[str, tuple[str, str, str]] = {}
    for fname in (
        "khtn6_kntt_curriculum.json",
        "khtn7_kntt_curriculum.json",
        "khtn8_kntt_curriculum.json",
        "khtn9_kntt_curriculum.json",
    ):
        path = ROOT / "data" / fname
        if not path.is_file():
            continue
        raw = json.loads(path.read_text(encoding="utf-8"))
        for ch in raw.get("chapters", []):
            for les in ch.get("lessons", []):
                for t in les.get("glossary_seed", []):
                    key = t["en"].strip().lower()
                    if key not in lookup and t.get("ipa"):
                        lookup[key] = (
                            t["ipa"],
                            t.get("symbol_or_formula", ""),
                            t.get("note", ""),
                        )
    sp_path = ROOT / "data" / "english_for_science_study_pack.json"
    if sp_path.is_file():
        sp = json.loads(sp_path.read_text(encoding="utf-8"))
        for unit in sp.get("units", []):
            for it in unit.get("items", []):
                key = it["term_en"].strip().lower()
                if key not in lookup and it.get("ipa"):
                    lookup[key] = (it["ipa"], "", it.get("iupac_note") or "")
    for key, val in TERM_METADATA.items():
        lookup.setdefault(key, val)
    return lookup


def _build_aligned_curriculum_json(book: dict[str, Any]) -> dict[str, Any]:
    """Synchronize data/khtn7_kntt_curriculum.json with the 42 official KNTT Grade 7 lessons."""
    existing = json.loads(OUT_CURRICULUM_PATH.read_text(encoding="utf-8"))
    ipa_lookup = _load_known_ipa_lookup()

    old_by_no: dict[int, dict[str, Any]] = {}
    for ch in existing["chapters"]:
        for les in ch["lessons"]:
            old_by_no[les["lesson_no"]] = les

    # Custom integration links for adjusted lessons 32..35
    custom_links: dict[int, list[dict[str, Any]]] = {
        32: [
            {
                "target_lesson_no": 30,
                "note_vi": "Thí nghiệm chứng minh vai trò mạch gỗ (Xylem) và thoát hơi nước qua lá.",
            },
            {
                "target_lesson_no": 1,
                "note_vi": "Thiết kế mẫu đối chứng (Control bag) theo phương pháp tìm hiểu tự nhiên.",
            },
        ],
        33: [
            {
                "target_lesson_no": 15,
                "note_vi": "Cây non hướng về nguồn sáng nhờ tính hướng sáng (Phototropism).",
            },
            {
                "target_lesson_no": 34,
                "note_vi": "Cơ sở khoa học để vận dụng cảm ứng và tập tính vào sản xuất và đời sống.",
            },
        ],
        34: [
            {
                "target_lesson_no": 33,
                "note_vi": "Ứng dụng tính hướng sáng, hướng tiếp xúc và tập tính học được ở động vật.",
            }
        ],
        35: [
            {
                "target_lesson_no": 33,
                "note_vi": "Quan sát tính hướng sáng và cảm ứng của cây trồng trong thực hành.",
            }
        ],
    }

    chapters_out: dict[int, dict[str, Any]] = {}
    for ch_no in range(1, 12):
        meta = CHAPTER_META[ch_no]
        chapters_out[ch_no] = {
            "chapter_no": ch_no,
            "code": meta["code"],
            "title_vi": meta["title_vi"],
            "title_en": meta["title_en"],
            "discipline": meta["discipline"],
            "lessons": [],
        }

    for L in book["lessons"]:
        lno = L["lesson_no"]
        ch_no = L["chapter_no"]
        disc = CHAPTER_META[ch_no]["discipline"]

        # Map old metadata carefully (for 32/33 where numbering shifted)
        if lno == 32:
            old_terms: list[dict[str, Any]] = []
            old_links = custom_links[32]
        elif lno == 33:
            old_terms = [
                *old_by_no.get(32, {}).get("glossary_seed", []),
                *old_by_no.get(33, {}).get("glossary_seed", []),
            ]
            old_links = custom_links[33]
        else:
            old_lesson = old_by_no.get(lno, {})
            old_terms = list(old_lesson.get("glossary_seed", []))
            old_links = custom_links.get(
                lno,
                [
                    lk
                    for lk in old_lesson.get("integration_links", [])
                    if 1 <= int(lk["target_lesson_no"]) <= 42
                    and int(lk["target_lesson_no"]) != lno
                ],
            )

        # Merge existing rich IUPAC/IPA terms + docx vocabulary without UK/US duplicates
        merged_terms: list[dict[str, Any]] = []
        seen_canon: set[str] = set()

        def _canon(term_en: str) -> str:
            low = term_en.strip().lower()
            return CANONICAL_EQUIV.get(low, low)

        for t in old_terms:
            c = _canon(t["en"])
            if c in seen_canon:
                continue
            seen_canon.add(c)
            merged_terms.append(t)

        for v in L["vocabulary"]:
            en_raw = v["en"].strip()
            vi_raw = v["vi"].strip()
            c = _canon(en_raw)
            if c in seen_canon:
                continue
            seen_canon.add(c)
            ipa, sym, note = ipa_lookup.get(en_raw.lower(), ("", "", ""))
            merged_terms.append(
                {
                    "en": _capitalize_term(en_raw),
                    "vi": _capitalize_term(vi_raw),
                    "ipa": ipa,
                    "symbol_or_formula": sym,
                    "note": note,
                }
            )

        overview = L["core_knowledge"]["overview"]
        summary_vi = overview[0]["vi"] if overview else f"Bài {lno}: {L['title_vi']}."
        summary_en = overview[0]["en"] if overview else f"Grade 7 Lesson {lno}: {L['title_en']}."

        chapters_out[ch_no]["lessons"].append(
            {
                "lesson_no": lno,
                "title_vi": L["title_vi"],
                "title_en": L["title_en"],
                "discipline": disc,
                "is_practical": lno in PRACTICAL_LESSONS,
                "summary_vi": summary_vi,
                "summary_en": summary_en,
                "integration_links": old_links,
                "glossary_seed": merged_terms,
            }
        )

    return {
        "metadata": {
            **existing["metadata"],
            "total_lessons": 42,
        },
        "chapters": [chapters_out[i] for i in range(1, 12)],
    }


def _lint_payload(payload: dict[str, Any], label: str) -> None:
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    patterns = [
        (r["pattern"], r["recommended"], re.compile(r["pattern"], re.IGNORECASE))
        for r in rules["deprecated_terms_to_flag"]
    ]

    def _walk(obj: Any, path: str = "") -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k == "note":
                    continue
                _walk(v, f"{path}.{k}")
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                _walk(item, f"{path}[{idx}]")
        elif isinstance(obj, str):
            for pat_s, rec, rx in patterns:
                m = rx.search(obj)
                if m:
                    raise AssertionError(
                        f"IUPAC/SI lint violation in {label} at {path}: matched '{m.group(0)}' "
                        f"(pattern={pat_s}, recommended={rec})"
                    )

    _walk(payload)


def main() -> None:
    book = _parse_docx(DOCX_PATH)
    _lint_payload(book, OUT_BOOK_PATH.name)
    OUT_BOOK_PATH.write_text(
        json.dumps(book, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    curriculum = _build_aligned_curriculum_json(book)
    _lint_payload(curriculum, OUT_CURRICULUM_PATH.name)
    OUT_CURRICULUM_PATH.write_text(
        json.dumps(curriculum, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    total_terms = sum(
        len(les["glossary_seed"])
        for ch in curriculum["chapters"]
        for les in ch["lessons"]
    )
    missing_ipa = sum(
        1
        for ch in curriculum["chapters"]
        for les in ch["lessons"]
        for t in les["glossary_seed"]
        if not t.get("ipa")
    )
    print(
        f"PASS: {OUT_BOOK_PATH.name} ({book['metadata']['total_lessons']} lessons, "
        f"{book['metadata']['total_questions']} questions) & "
        f"{OUT_CURRICULUM_PATH.name} ({curriculum['metadata']['total_lessons']} lessons, "
        f"{total_terms} glossary terms, missing_ipa={missing_ipa})."
    )


if __name__ == "__main__":
    main()
