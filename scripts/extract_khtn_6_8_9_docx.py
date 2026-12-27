"""Extract structured Grade 6, 8, and 9 bilingual lessons from SciLingo Word companions.

Sources:
  - data/SciLingo_KHTN6_Viet_Anh.docx (55 lessons, 10 chapters, 2,475 questions)
  - data/SciLingo_KHTN8_Viet_Anh.docx (47 lessons, 9 chapters, 2,115 questions)
  - data/SciLingo_KHTN9_Viet_Anh.docx (51 lessons, 15 chapters, 2,295 questions)

Produces:
  1. data/khtn{6,8,9}_bilingual_lessons.json — full bilingual textbook content, 45 practice
     items/lesson, matching legends, datasets/quantitative models, answer keys, marking guidance,
     STEM projects, career tasks, and curated external links.
  2. Synchronizes data/khtn{6,8,9}_kntt_curriculum.json — official KNTT curriculum trees
     (Grade 6: 55, Grade 8: 47, Grade 9: 51 lessons across 15 chapters) with merged IUPAC/SI/IPA
     glossary terms, valid CV 5208 integration links, and bilingual summaries.
"""

from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
RULES_PATH = ROOT / "data" / "terminology_rules.json"
IPA_EXTRA_PATH = ROOT / "scripts" / "khtn_6_8_9_ipa.json"

NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
W_VAL = f"{{{NS['w']}}}val"
R_ID = f"{{{NS['r']}}}id"

BLOCKED_URL_SUBSTRINGS = ("chatgpt.com/library",)

GRADE_CONFIGS: dict[int, dict[str, Any]] = {
    6: {
        "docx": "data/SciLingo_KHTN6_Viet_Anh.docx",
        "book_out": "data/khtn6_bilingual_lessons.json",
        "curriculum_out": "data/khtn6_kntt_curriculum.json",
        "expected_lessons": 55,
        "expected_chapters": 10,
        "title_vi": "Khoa học tự nhiên 6 — Sách học tập & Thực hành Song ngữ",
        "title_en": "Grade 6 Natural Science — Bilingual Teaching & Practice",
        "practical_lessons": {21, 24, 28, 31, 33, 35, 37},
        "chapter_meta": {
            1: (
                "CHUONG_I",
                "Chương I. Mở đầu về Khoa học tự nhiên",
                "Chapter I. Introduction to Natural Science",
                "general_lab",
            ),
            2: (
                "CHUONG_II",
                "Chương II. Chất quanh ta",
                "Chapter II. Matter Around Us",
                "chemistry",
            ),
            3: (
                "CHUONG_III",
                "Chương III. Một số vật liệu, nguyên liệu, nhiên liệu, lương thực – thực phẩm",
                "Chapter III. Materials, Raw Materials, Fuels and Food",
                "chemistry",
            ),
            4: (
                "CHUONG_IV",
                "Chương IV. Hỗn hợp. Tách chất ra khỏi hỗn hợp",
                "Chapter IV. Mixtures and Separation Techniques",
                "chemistry",
            ),
            5: ("CHUONG_V", "Chương V. Tế bào", "Chapter V. The Cell", "biology"),
            6: (
                "CHUONG_VI",
                "Chương VI. Từ tế bào đến cơ thể",
                "Chapter VI. From Cells to Organisms",
                "biology",
            ),
            7: (
                "CHUONG_VII",
                "Chương VII. Đa dạng thế giới sống",
                "Chapter VII. Diversity of the Living World",
                "biology",
            ),
            8: (
                "CHUONG_VIII",
                "Chương VIII. Lực trong đời sống",
                "Chapter VIII. Forces in Daily Life",
                "physics",
            ),
            9: ("CHUONG_IX", "Chương IX. Năng lượng", "Chapter IX. Energy", "physics"),
            10: (
                "CHUONG_X",
                "Chương X. Trái Đất và bầu trời",
                "Chapter X. Earth and the Sky",
                "physics",
            ),
        },
    },
    8: {
        "docx": "data/SciLingo_KHTN8_Viet_Anh.docx",
        "book_out": "data/khtn8_bilingual_lessons.json",
        "curriculum_out": "data/khtn8_kntt_curriculum.json",
        "expected_lessons": 47,
        "expected_chapters": 9,
        "title_vi": "Khoa học tự nhiên 8 — Sách học tập & Thực hành Song ngữ",
        "title_en": "Grade 8 Natural Science — Bilingual Teaching & Practice",
        "practical_lessons": {1, 14, 21, 25, 31, 32, 33, 34, 35},
        "chapter_meta": {
            1: ("MO_DAU", "Mở đầu", "Introduction", "general_lab"),
            2: (
                "CHUONG_I",
                "Chương I. Phản ứng hóa học",
                "Chapter I. Chemical Reactions",
                "chemistry",
            ),
            3: (
                "CHUONG_II",
                "Chương II. Một số hợp chất thông dụng",
                "Chapter II. Common Chemical Compounds",
                "chemistry",
            ),
            4: (
                "CHUONG_III",
                "Chương III. Khối lượng riêng và áp suất",
                "Chapter III. Density and Pressure",
                "physics",
            ),
            5: (
                "CHUONG_IV",
                "Chương IV. Tác dụng làm quay của lực",
                "Chapter IV. Turning Effects of Forces",
                "physics",
            ),
            6: ("CHUONG_V", "Chương V. Điện", "Chapter V. Electricity", "physics"),
            7: ("CHUONG_VI", "Chương VI. Nhiệt", "Chapter VI. Thermal Physics", "physics"),
            8: (
                "CHUONG_VII",
                "Chương VII. Sinh học cơ thể người",
                "Chapter VII. Human Biology",
                "biology",
            ),
            9: (
                "CHUONG_VIII",
                "Chương VIII. Sinh vật và môi trường",
                "Chapter VIII. Organisms and the Environment",
                "biology",
            ),
        },
    },
    9: {
        "docx": "data/SciLingo_KHTN9_Viet_Anh.docx",
        "book_out": "data/khtn9_bilingual_lessons.json",
        "curriculum_out": "data/khtn9_kntt_curriculum.json",
        "expected_lessons": 51,
        "expected_chapters": 15,
        "title_vi": "Khoa học tự nhiên 9 — Sách học tập & Thực hành Song ngữ",
        "title_en": "Grade 9 Natural Science — Bilingual Teaching & Practice",
        "practical_lessons": {1, 9},
        "chapter_meta": {
            1: ("MO_DAU", "Mở đầu", "Introduction", "general_lab"),
            2: (
                "CHUONG_I",
                "Chương I. Năng lượng cơ học",
                "Chapter I. Mechanical Energy",
                "physics",
            ),
            3: ("CHUONG_II", "Chương II. Ánh sáng", "Chapter II. Light", "physics"),
            4: ("CHUONG_III", "Chương III. Điện", "Chapter III. Electricity", "physics"),
            5: ("CHUONG_IV", "Chương IV. Điện từ", "Chapter IV. Electromagnetism", "physics"),
            6: (
                "CHUONG_V",
                "Chương V. Năng lượng với cuộc sống",
                "Chapter V. Energy in Daily Life",
                "physics",
            ),
            7: (
                "CHUONG_VI",
                "Chương VI. Kim loại. Sự khác nhau cơ bản giữa phi kim và kim loại",
                "Chapter VI. Metals and Nonmetals",
                "chemistry",
            ),
            8: (
                "CHUONG_VII",
                "Chương VII. Giới thiệu về chất hữu cơ. Hydrocarbon và nhiên liệu",
                "Chapter VII. Organic Compounds, Hydrocarbons and Fuels",
                "chemistry",
            ),
            9: (
                "CHUONG_VIII",
                "Chương VIII. Ethylic alcohol và Acetic acid",
                "Chapter VIII. Ethylic Alcohol and Acetic Acid",
                "chemistry",
            ),
            10: (
                "CHUONG_IX",
                "Chương IX. Lipid. Carbohydrate. Protein. Polymer",
                "Chapter IX. Lipids, Carbohydrates, Proteins and Polymers",
                "chemistry",
            ),
            11: (
                "CHUONG_X",
                "Chương X. Khai thác tài nguyên từ vỏ Trái Đất",
                "Chapter X. Earth's Crust Resources",
                "chemistry",
            ),
            12: (
                "CHUONG_XI",
                "Chương XI. Di truyền học Mendel. Cơ sở phân tử của di truyền",
                "Chapter XI. Mendelian and Molecular Genetics",
                "biology",
            ),
            13: (
                "CHUONG_XII",
                "Chương XII. Di truyền nhiễm sắc thể",
                "Chapter XII. Chromosomal Inheritance",
                "biology",
            ),
            14: (
                "CHUONG_XIII",
                "Chương XIII. Di truyền học với con người và đời sống",
                "Chapter XIII. Human Genetics and Biotechnology",
                "biology",
            ),
            15: ("CHUONG_XIV", "Chương XIV. Tiến hóa", "Chapter XIV. Evolution", "biology"),
        },
    },
}

# Mapping from new official 51-lesson Grade 9 numbers -> legacy 45-lesson numbers (for preserving
# curated legacy glossary terms & integration links cleanly)
G9_NEW_TO_OLD: dict[int, int] = {
    1: 1,
    2: 2,
    3: 3,
    4: 4,
    5: 5,
    6: 6,
    7: 7,
    8: 8,
    9: 9,
    10: 10,
    11: 11,
    12: 12,
    13: 13,
    14: 14,
    15: 15,
    16: 16,
    18: 17,
    19: 18,
    20: 19,
    21: 20,
    22: 21,
    23: 22,
    24: 23,
    25: 24,
    26: 25,
    27: 26,
    28: 27,
    29: 28,
    30: 29,
    31: 30,
    32: 31,
    33: 32,
    34: 33,
    35: 34,
    36: 35,
    37: 36,
    38: 37,
    39: 39,
    40: 40,
    41: 38,
    42: 41,
    43: 42,
    44: 43,
    45: 43,
    46: 44,
    47: 44,
    49: 45,
    50: 45,
}
G9_OLD_TO_NEW: dict[int, int] = {
    1: 1,
    2: 2,
    3: 3,
    4: 4,
    5: 5,
    6: 6,
    7: 7,
    8: 8,
    9: 9,
    10: 10,
    11: 11,
    12: 12,
    13: 13,
    14: 14,
    15: 15,
    16: 16,
    17: 18,
    18: 19,
    19: 20,
    20: 21,
    21: 22,
    22: 23,
    23: 24,
    24: 25,
    25: 26,
    26: 27,
    27: 28,
    28: 29,
    29: 30,
    30: 31,
    31: 32,
    32: 33,
    33: 34,
    34: 35,
    35: 36,
    36: 37,
    37: 38,
    38: 41,
    39: 39,
    40: 40,
    41: 42,
    42: 43,
    43: 44,
    44: 47,
    45: 49,
}

G9_EXTRA_LINKS: dict[int, list[dict[str, Any]]] = {
    17: [
        {
            "target_lesson_no": 16,
            "note_vi": "So sánh năng lượng tái tạo với nhiên liệu hóa thạch trong vòng năng lượng Trái Đất.",
        },
        {
            "target_lesson_no": 35,
            "note_vi": "Năng lượng tái tạo giúp giảm phát thải khí nhà kính và ứng phó ấm lên toàn cầu.",
        },
    ],
    45: [
        {
            "target_lesson_no": 37,
            "note_vi": "Đối chiếu di truyền liên kết (Morgan) với quy luật phân li độc lập của Mendel.",
        }
    ],
    46: [
        {
            "target_lesson_no": 41,
            "note_vi": "Phân biệt đột biến nhiễm sắc thể với đột biến gene ở cấp độ phân tử.",
        },
        {
            "target_lesson_no": 47,
            "note_vi": "Ứng dụng phát hiện hội chứng di truyền ở người (Down, Turner).",
        },
    ],
    48: [
        {
            "target_lesson_no": 38,
            "note_vi": "Công nghệ di truyền dựa trên thao tác DNA tái tổ hợp và biểu hiện gene.",
        },
        {
            "target_lesson_no": 47,
            "note_vi": "Tư vấn di truyền và đạo đức sinh học trong ứng dụng công nghệ di truyền.",
        },
    ],
    50: [
        {
            "target_lesson_no": 49,
            "note_vi": "Cơ chế tiến hóa kết hợp đột biến, giao phối và chọn lọc tự nhiên.",
        }
    ],
    51: [
        {
            "target_lesson_no": 50,
            "note_vi": "Lịch sử phát sinh và phát triển sự sống trên Trái Đất qua các đại địa chất.",
        },
        {
            "target_lesson_no": 35,
            "note_vi": "Liên hệ lịch sử khí quyển, chu trình carbon và sự biến đổi sinh giới.",
        },
    ],
}


def _text(elem: ET.Element) -> str:
    return "".join(t.text or "" for t in elem.findall(".//w:t", NS)).strip()


def _style(p: ET.Element) -> str:
    ps = p.find(".//w:pStyle", NS)
    return ps.attrib.get(W_VAL, "Normal") if ps is not None else "Normal"


def _split_bilingual(raw: str) -> tuple[str, str]:
    cleaned = raw.strip()
    if "   /   " in cleaned:
        left, right = cleaned.split("   /   ", 1)
        return left.strip(), right.strip()
    if "  /  " in cleaned:
        left, right = cleaned.split("  /  ", 1)
        return left.strip(), right.strip()
    if " / " in cleaned:
        left, right = cleaned.split(" / ", 1)
        return left.strip(), right.strip()
    return cleaned, cleaned


def _split_tf_statement(raw: str) -> tuple[str, str]:
    """Split a T/F statement that may contain '→' connecting two bilingual pairs."""
    cleaned = raw.strip()
    if "   →   " in cleaned or "  →  " in cleaned or " → " in cleaned:
        parts = re.split(r"\s+→\s+", cleaned, maxsplit=1)
        left_vi, left_en = _split_bilingual(parts[0])
        right_vi, right_en = _split_bilingual(parts[1])
        return f"{left_vi} → {right_vi}", f"{left_en} → {right_en}"
    return _split_bilingual(cleaned)


def _extract_links(p: ET.Element, rels: dict[str, str]) -> list[str]:
    urls: list[str] = []
    for hl in p.findall(".//w:hyperlink", NS):
        rid = hl.attrib.get(R_ID)
        if rid and rid in rels:
            candidate = rels[rid].strip()
            if candidate.startswith("http") and not any(
                bad in candidate for bad in BLOCKED_URL_SUBSTRINGS
            ):
                urls.append(candidate)
    return urls


def _strip_number_prefix(text: str) -> tuple[int | None, str]:
    m = re.match(r"^(\d{1,2})\.\s*(.+)$", text.strip())
    if not m:
        return None, text.strip()
    return int(m.group(1)), m.group(2).strip()


def _pair_bilingual_paragraphs(items: list[tuple[str, str]]) -> list[dict[str, str]]:
    pairs: list[dict[str, str]] = []
    i = 0
    while i < len(items):
        st, txt = items[i]
        if st != "English":
            if i + 1 < len(items) and items[i + 1][0] == "English":
                pairs.append({"vi": txt, "en": items[i + 1][1]})
                i += 2
            else:
                vi, en = _split_bilingual(txt)
                pairs.append({"vi": vi, "en": en})
                i += 1
        else:
            pairs.append({"vi": "", "en": txt})
            i += 1
    return pairs


def _parse_mcq_options_line(line: str, lesson_no: int, qno: int) -> list[dict[str, str]]:
    """Split a single-line 'A  ...    B  ...    C  ...    D  ...' option row into 4 items."""
    parts = re.split(r"\s{2,}(?=[B-D]\s{2})", line.strip())
    if len(parts) != 4:
        parts = re.split(r"\s+(?=[B-D]\s{2})", line.strip())
    assert len(parts) == 4, f"L{lesson_no} Q{qno}: expected 4 options, got {len(parts)} in {line!r}"
    options: list[dict[str, str]] = []
    for expected_label, chunk in zip(("A", "B", "C", "D"), parts, strict=True):
        m = re.match(r"^([A-D])\s+(.+)$", chunk.strip())
        assert m and m.group(1) == expected_label, (
            f"L{lesson_no} Q{qno}: bad option chunk {chunk!r} (expected {expected_label})"
        )
        opt_vi, opt_en = _split_bilingual(m.group(2))
        options.append({"label": expected_label, "vi": opt_vi, "en": opt_en})
    return options


def _parse_concept_line(line: str) -> dict[str, str] | None:
    """Parse '<term_vi> · <exp_vi> / <term_en> · <exp_en>' (with · or • bullet)."""
    vi_side, en_side = _split_bilingual(line)
    m_vi = re.split(r"\s+[•·]\s+", vi_side, maxsplit=1)
    m_en = re.split(r"\s+[•·]\s+", en_side, maxsplit=1)
    if len(m_vi) == 2 and len(m_en) == 2:
        return {
            "term_vi": m_vi[0].strip(),
            "term_en": m_en[0].strip(),
            "explanation_vi": m_vi[1].strip(),
            "explanation_en": m_en[1].strip(),
        }
    # Some shared single-language terms may have 'term · exp_vi / exp_en' or similar
    if len(m_vi) == 2 and len(m_en) == 1:
        return {
            "term_vi": m_vi[0].strip(),
            "term_en": m_vi[0].strip(),
            "explanation_vi": m_vi[1].strip(),
            "explanation_en": m_en[0].strip(),
        }
    return None


def _parse_ak_b_corrections(lines: list[tuple[str, str]]) -> dict[int, tuple[str, str]]:
    """Extract per-question explanations for B1..B10 from Answer Key Section B."""
    explanations: dict[int, tuple[str, str]] = {}
    for _st, txt in lines:
        # Format 1: '1 → term_vi / term_en    3 → ...    4 → ...'
        if "→" in txt and re.match(r"^\d+\s*→", txt):
            chunks = re.split(r"\s{2,}(?=\d+\s*→)", txt)
            for ch in chunks:
                m = re.match(r"^(\d+)\s*→\s*(.+)$", ch.strip())
                if m:
                    qno = int(m.group(1))
                    v, e = _split_bilingual(m.group(2))
                    explanations[qno] = (f"Thuật ngữ đúng: {v}.", f"Correct term: {e}.")
            continue

        # Format 2 (Grade 8/9): '6–9  •  y(3) = 16  ·  y(8) = 26  ·  Δy = 2Δx  ·  ...'
        if txt.startswith("6–9") or txt.startswith("6-9"):
            after = re.split(r"\s+[•·]\s+", txt, maxsplit=1)[-1]
            sub_items = [s.strip() for s in re.split(r"\s+[·•]\s+", after) if s.strip()]
            if len(sub_items) == 4:
                for qno, sub in zip((6, 7, 8, 9), sub_items, strict=True):
                    explanations[qno] = (sub, sub)
            else:
                for qno in (6, 7, 8, 9):
                    explanations[qno] = (after, after)
            continue

        # Format 3 (Grade 6): 'A = 14  B = 20  C = 17  •  x̄ = 17  •  R = 6'
        if txt.startswith("A ="):
            for qno in (6, 7, 8, 9):
                explanations[qno] = (txt, txt)
            continue

        # Format 4: '10. <vi> / <en>'
        m10 = re.match(r"^10\.\s*(.+)$", txt)
        if m10:
            v, e = _split_bilingual(m10.group(1))
            explanations[10] = (v, e)
            continue

        # Format 5 (Grade 6 smallprint for Q10):
        if "Ghép lại ví dụ sai" not in txt and 10 not in explanations:
            v, e = _split_bilingual(txt)
            explanations[10] = (v, e)

    return explanations


def _parse_ak_c(lines: list[tuple[str, str]], lesson_no: int) -> dict[int, dict[str, str]]:
    """Parse Section C answer key (handles both 1-per-line G6 and multi-per-line G8/G9)."""
    out: dict[int, dict[str, str]] = {}
    for _st, txt in lines:
        # Split chunks separated by 2+ spaces before '<num>. '
        chunks = re.split(r"\s{2,}(?=\d{1,2}\.\s+)", txt.strip())
        for ch in chunks:
            qno, body = _strip_number_prefix(ch)
            if qno is not None and 1 <= qno <= 10:
                vi, en = _split_bilingual(body)
                out[qno] = {"answer_vi": vi, "answer_en": en}
    assert len(out) == 10, f"L{lesson_no}: expected 10 short-answer keys, got {sorted(out.keys())}"
    return out


def _parse_ak_d(
    lines: list[tuple[str, str]], lesson_no: int
) -> tuple[dict[int, dict[str, str]], dict[str, str] | None]:
    """Parse Section D extended marking guidance (1..5) + optional rubric."""
    raw_items: dict[int, list[str]] = {}
    rubric: dict[str, str] | None = None
    cur_no: int | None = None

    for st, txt in lines:
        if st == "Normal" and ("3 điểm" in txt or "out of 3" in txt or "Three marks" in txt):
            r_vi, r_en = _split_bilingual(txt)
            rubric = {"vi": r_vi, "en": r_en}
            continue
        qno, body = _strip_number_prefix(txt)
        if qno is not None and 1 <= qno <= 5:
            cur_no = qno
            raw_items.setdefault(qno, []).append(body)
        elif cur_no is not None:
            raw_items[cur_no].append(txt)

    assert len(raw_items) == 5, (
        f"L{lesson_no}: expected 5 extended guidances, got {sorted(raw_items.keys())}"
    )

    out: dict[int, dict[str, str]] = {}
    for qno in range(1, 6):
        vi_parts: list[str] = []
        en_parts: list[str] = []
        for seg in raw_items[qno]:
            if "•" in seg and "→" in seg:
                # Structured comparison line: 'term_vi / term_en • def_vi / def_en → ex_vi / ex_en'
                segs = re.split(r"\s+[•→]\s+", seg)
                v_sub, e_sub = [], []
                for s in segs:
                    sv, se = _split_bilingual(s)
                    v_sub.append(sv)
                    e_sub.append(se)
                vi_parts.append(" · ".join(v_sub))
                en_parts.append(" · ".join(e_sub))
            else:
                # May have two bilingual sentences on one line (e.g. D5 in G8/G9)
                sub_pairs = re.split(r"\s{2,}(?=[A-ZĐÀ-Ỹ])", seg)
                if len(sub_pairs) > 1 and all(" / " in p for p in sub_pairs):
                    for sp in sub_pairs:
                        sv, se = _split_bilingual(sp)
                        vi_parts.append(sv)
                        en_parts.append(se)
                else:
                    sv, se = _split_bilingual(seg)
                    vi_parts.append(sv)
                    en_parts.append(se)
        out[qno] = {
            "guidance_vi": " ".join(vi_parts).strip(),
            "guidance_en": " ".join(en_parts).strip(),
        }
    return out, rubric


def _parse_ak_a(
    lines: list[tuple[str, str]], lesson_no: int
) -> tuple[dict[int, str], dict[int, tuple[str, str]]]:
    """Parse Section A MCQ answers (1..20) and optional per-question explanation notes."""
    ans_map: dict[int, str] = {}
    notes: dict[int, tuple[str, str]] = {}

    for st, txt in lines:
        if st == "Normal":
            for num, letter in re.findall(r"\b(\d{1,2})\s+([A-D])\b", txt):
                ans_map[int(num)] = letter
        else:
            # Grade 8/9 Q15 note: '15. <vi> / <en>'
            m15 = re.match(r"^(\d{1,2})\.\s+(.+)$", txt)
            if m15:
                v, e = _split_bilingual(m15.group(2))
                notes[int(m15.group(1))] = (v, e)
                continue
            # Grade 6 Q20 note: '20  •  <vi> / <en>'
            m20 = re.match(r"^(\d{1,2})\s+[•·]\s+(.+)$", txt)
            if m20:
                v, e = _split_bilingual(m20.group(2))
                notes[int(m20.group(1))] = (v, e)
                continue
            # Grade 8/9 Q16-20 model line: 'y = 10 + 2x  •  16 → 24  17 → 4 ...'
            if "→" in txt and "•" in txt:
                formula_part, vals_part = txt.split("•", 1)
                formula_part = formula_part.strip()
                for qnum, val in re.findall(r"(\d{1,2})\s*→\s*([^\s]+)", vals_part):
                    note = f"{formula_part} ⇒ {val}"
                    notes[int(qnum)] = (note, note)

    assert len(ans_map) == 20, f"L{lesson_no}: expected 20 MCQ answers, got {len(ans_map)}"
    return ans_map, notes


def _parse_docx(grade: int, cfg: dict[str, Any]) -> dict[str, Any]:
    docx_path = ROOT / cfg["docx"]
    with zipfile.ZipFile(docx_path) as zf:
        rels_root = ET.fromstring(zf.read("word/_rels/document.xml.rels"))
        rels = {r.attrib["Id"]: r.attrib.get("Target", "") for r in rels_root}
        body = ET.fromstring(zf.read("word/document.xml")).find("w:body", NS)
        assert body is not None, f"Missing w:body in {docx_path}"

    elems = list(body)
    how_to_use: list[dict[str, str]] = []
    resources_intro_raw: list[tuple[str, str]] = []
    global_resources: list[dict[str, Any]] = []

    lessons_raw: dict[int, dict[str, Any]] = {}
    answer_keys_raw: dict[int, dict[str, list[tuple[str, str]]]] = {}

    mode = "cover"
    how_h2_vi = ""
    how_h2_en = ""
    how_buf: list[tuple[str, str]] = []

    chapter_order: list[str] = []
    current_lesson_no: int | None = None
    section = ""
    ak_lesson_no: int | None = None
    ak_section = ""

    def flush_how_to_use() -> None:
        nonlocal how_h2_vi, how_h2_en, how_buf
        if how_h2_vi and how_buf:
            pairs = _pair_bilingual_paragraphs(how_buf)
            body_vi = " ".join(p["vi"] for p in pairs if p["vi"]).strip()
            body_en = " ".join(p["en"] for p in pairs if p["en"]).strip()
            how_to_use.append(
                {
                    "vi": f"{how_h2_vi}: {body_vi}",
                    "en": f"{how_h2_en}: {body_en}",
                }
            )
        how_h2_vi = ""
        how_h2_en = ""
        how_buf = []

    for idx, child in enumerate(elems):
        tag = child.tag.split("}")[-1]
        if tag == "p":
            st = _style(child)
            txt = _text(child)
            if not txt:
                continue
            links = _extract_links(child, rels)

            # Mode transitions on Heading1
            if st == "Heading1":
                if txt.startswith("Cách học cùng SciLingo"):
                    mode = "how_to_use"
                    continue
                if txt.startswith("Mục lục"):
                    if mode == "how_to_use":
                        flush_how_to_use()
                    mode = "toc"
                    continue
                if (
                    "Sources" in txt
                    or txt.startswith("Nguồn và phạm vi")
                    or txt.startswith("Nguồn học liệu")
                ):
                    mode = "resources"
                    current_lesson_no = None
                    ak_lesson_no = None
                    continue

                # Lesson Heading1 (preceded by lesson Kicker '01 • <chapter>')
                prev_kicker = ""
                if (
                    idx > 0
                    and elems[idx - 1].tag.endswith("}p")
                    and _style(elems[idx - 1]) == "Kicker"
                ):
                    prev_kicker = _text(elems[idx - 1])
                m_k = re.match(r"^(\d{2})\s+•\s+(.+)$", prev_kicker)
                if m_k:
                    mode = "lesson"
                    lno = int(m_k.group(1))
                    ch_raw = m_k.group(2).strip()
                    if ch_raw not in chapter_order:
                        chapter_order.append(ch_raw)
                    ch_no = chapter_order.index(ch_raw) + 1
                    kicker_vi, kicker_en = _split_bilingual(ch_raw)
                    current_lesson_no = lno
                    section = "header"
                    lessons_raw[lno] = {
                        "lesson_no": lno,
                        "chapter_no": ch_no,
                        "kicker_vi": kicker_vi,
                        "kicker_en": kicker_en,
                        "title_vi": txt,
                        "title_en": "",
                        "vocab_rows": [],
                        "core_raw": [],
                        "extension_raw": [],
                        "further_raw": [],
                        "reading_notes": [],
                        "misconception_raw": [],
                        "worked_raw": [],
                        "quant_raw": [],
                        "quant_formula": "",
                        "quant_table": [],
                        "quant_note": "",
                        "media_resources": [],
                        "mcq_instruction_raw": "",
                        "mcq_matching_instruction_raw": "",
                        "mcq_matching_codes_raw": [],
                        "mcq_data_raw": [],
                        "mcq_raw": [],
                        "tf_instruction_raw": "",
                        "tf_data_raw": [],
                        "tf_raw": [],
                        "short_instruction_raw": "",
                        "short_raw": [],
                        "extended_raw": [],
                        "stem_raw": [],
                        "stem_worksheet_cols": [],
                        "career_title": ("", ""),
                        "career_raw": [],
                    }
                    continue

            # Answer key start kicker
            if st == "Kicker" and "Đáp án và gợi ý" in txt:
                m_ak = re.match(r"^(\d{2})\s+•", txt)
                if m_ak:
                    mode = "answer_key"
                    current_lesson_no = None
                    ak_lesson_no = int(m_ak.group(1))
                    ak_section = ""
                    answer_keys_raw[ak_lesson_no] = {"A": [], "B": [], "C": [], "D": []}
                    continue

            if mode == "how_to_use":
                if st == "Heading2":
                    flush_how_to_use()
                    how_h2_vi, how_h2_en = _split_bilingual(txt)
                elif st in ("Normal", "English"):
                    how_buf.append((st, txt))
                continue

            if mode == "resources":
                if st == "Tocline" and links:
                    l_vi, l_en = _split_bilingual(txt)
                    global_resources.append({"label_vi": l_vi, "label_en": l_en, "url": links[0]})
                elif st in ("Normal", "English"):
                    resources_intro_raw.append((st, txt))
                continue

            if mode == "answer_key" and ak_lesson_no is not None:
                if st == "Tocline":
                    continue
                if st == "Heading2":
                    if txt.startswith("A "):
                        ak_section = "A"
                    elif txt.startswith("B "):
                        ak_section = "B"
                    elif txt.startswith("C "):
                        ak_section = "C"
                    elif txt.startswith("D "):
                        ak_section = "D"
                    continue
                if ak_section:
                    answer_keys_raw[ak_lesson_no][ak_section].append((st, txt))
                continue

            if mode == "lesson" and current_lesson_no is not None:
                L = lessons_raw[current_lesson_no]
                if st == "Kicker":
                    continue
                if st == "Smallprint" and txt.startswith("Mục lục / Contents"):
                    continue

                if section == "header" and st == "English":
                    L["title_en"] = txt
                    continue

                if st == "Heading2":
                    if txt.startswith("01 "):
                        section = "01_vocab"
                    elif txt.startswith("02 "):
                        section = "02_core"
                    elif txt.startswith("Mở rộng") or txt.startswith("Kết nối và nâng cao"):
                        section = "02_extension"
                    elif txt.startswith("Giải thích thêm") or txt.startswith("Liên hệ và kiểm tra"):
                        section = "02_further"
                    elif txt.startswith("Dễ nhầm"):
                        section = "02_misconception"
                    elif txt.startswith("Ví dụ có lời giải"):
                        section = "02_worked"
                    elif txt.startswith("Mô hình định lượng"):
                        section = "02_quant"
                    elif txt.startswith("y ="):
                        L["quant_formula"] = txt
                    elif txt.startswith("Học liệu số"):
                        section = "02_media"
                    elif txt.startswith("A   Chọn một đáp án"):
                        section = "03_mcq"
                    elif txt.startswith("A   Tiếp theo"):
                        section = "03_mcq_cont"
                    elif txt.startswith("A =") and section in ("03_mcq", "03_mcq_cont"):
                        L["mcq_data_raw"].append(("Heading2", txt))
                    elif txt.startswith("B   Đúng hay sai"):
                        section = "03_tf"
                    elif txt.startswith("C   Trả lời ngắn"):
                        section = "03_short"
                    elif txt.startswith("D   Tự luận"):
                        section = "03_extended"
                    elif txt.startswith("04 "):
                        section = "04_stem"
                    elif txt.startswith("Nghiên cứu và nghề nghiệp"):
                        section = "04_career"
                    continue

                # Route content inside each section
                if section == "02_core":
                    L["core_raw"].append((st, txt))
                elif section == "02_extension":
                    if st == "Tocline" and links:
                        l_vi, l_en = _split_bilingual(txt)
                        L["media_resources"].append(
                            {"label_vi": l_vi, "label_en": l_en, "url": links[0]}
                        )
                    elif st == "Smallprint":
                        if "Conceptual Integrated Science" in txt or "Đọc thêm" in txt:
                            L["reading_notes"].append(txt)
                    else:
                        L["extension_raw"].append((st, txt))
                elif section == "02_further":
                    if st == "Smallprint":
                        L["reading_notes"].append(txt)
                    elif st == "Tocline" and links:
                        l_vi, l_en = _split_bilingual(txt)
                        L["media_resources"].append(
                            {"label_vi": l_vi, "label_en": l_en, "url": links[0]}
                        )
                    else:
                        L["further_raw"].append((st, txt))
                elif section == "02_misconception":
                    L["misconception_raw"].append((st, txt))
                elif section == "02_worked":
                    L["worked_raw"].append((st, txt))
                elif section == "02_quant":
                    if st == "Smallprint":
                        L["quant_note"] = txt
                    else:
                        L["quant_raw"].append((st, txt))
                elif section == "02_media":
                    if st == "Tocline" and links:
                        l_vi, l_en = _split_bilingual(txt)
                        L["media_resources"].append(
                            {"label_vi": l_vi, "label_en": l_en, "url": links[0]}
                        )
                elif section == "03_mcq":
                    if st == "Smallprint" and not L["mcq_instruction_raw"]:
                        L["mcq_instruction_raw"] = txt
                    else:
                        L["mcq_raw"].append((st, txt))
                elif section == "03_mcq_cont":
                    if st == "Smallprint" and not L["mcq_matching_instruction_raw"]:
                        L["mcq_matching_instruction_raw"] = txt
                    elif st == "BilingualOption" and re.match(r"^[KLMPR]\s{2,}", txt):
                        L["mcq_matching_codes_raw"].append(txt)
                    elif st == "Normal":
                        L["mcq_data_raw"].append((st, txt))
                    else:
                        L["mcq_raw"].append((st, txt))
                elif section == "03_tf":
                    if st == "Smallprint" and not L["tf_instruction_raw"]:
                        L["tf_instruction_raw"] = txt
                    elif st == "Heading3" or (
                        st == "Normal" and not re.match(r"^\d{1,2}\.\s", txt)
                    ):
                        L["tf_data_raw"].append((st, txt))
                    else:
                        L["tf_raw"].append((st, txt))
                elif section == "03_short":
                    if st == "Smallprint" and not L["short_instruction_raw"]:
                        L["short_instruction_raw"] = txt
                    else:
                        L["short_raw"].append((st, txt))
                elif section == "03_extended":
                    L["extended_raw"].append((st, txt))
                elif section == "04_stem":
                    L["stem_raw"].append((st, txt))
                elif section == "04_career":
                    if st == "Heading3":
                        L["career_title"] = _split_bilingual(txt)
                    else:
                        L["career_raw"].append((st, txt))

        elif tag == "tbl" and mode == "lesson" and current_lesson_no is not None:
            L = lessons_raw[current_lesson_no]
            rows = child.findall("w:tr", NS)
            if section == "01_vocab" and len(rows) > 1:
                for tr in rows[1:]:
                    cells = [_text(tc) for tc in tr.findall("w:tc", NS)]
                    if len(cells) >= 2 and cells[0] and cells[1]:
                        ex_vi, ex_en = (
                            _split_bilingual(cells[2]) if len(cells) >= 3 and cells[2] else ("", "")
                        )
                        L["vocab_rows"].append(
                            {
                                "vi": cells[0],
                                "en": cells[1],
                                "example_vi": ex_vi,
                                "example_en": ex_en,
                            }
                        )
            elif section == "02_quant" and rows:
                L["quant_table"] = [[_text(tc) for tc in tr.findall("w:tc", NS)] for tr in rows]
            elif section == "04_stem" and rows:
                hdr_cells = [_text(tc) for tc in rows[0].findall("w:tc", NS)]
                L["stem_worksheet_cols"] = [
                    {"vi": vi, "en": en} for vi, en in (_split_bilingual(c) for c in hdr_cells if c)
                ]

    assert len(lessons_raw) == cfg["expected_lessons"], (
        f"Grade {grade}: expected {cfg['expected_lessons']} lessons, got {len(lessons_raw)}"
    )
    assert len(answer_keys_raw) == cfg["expected_lessons"], (
        f"Grade {grade}: expected {cfg['expected_lessons']} answer keys, got {len(answer_keys_raw)}"
    )
    assert len(chapter_order) == cfg["expected_chapters"], (
        f"Grade {grade}: expected {cfg['expected_chapters']} chapters, got {len(chapter_order)}"
    )

    structured_lessons: list[dict[str, Any]] = []
    for lno in sorted(lessons_raw):
        L = lessons_raw[lno]
        ak = answer_keys_raw[lno]
        assert len(L["vocab_rows"]) == 5, (
            f"G{grade} L{lno}: expected 5 vocab rows, got {len(L['vocab_rows'])}"
        )

        # 02 Core knowledge: separate overview paragraphs from term · def concepts
        overview_blocks: list[dict[str, str]] = []
        concept_cards: list[dict[str, str]] = []
        i_c = 0
        core_items = L["core_raw"]
        while i_c < len(core_items):
            st_c, txt_c = core_items[i_c]
            if (
                st_c == "Normal"
                and i_c + 1 < len(core_items)
                and core_items[i_c + 1][0] == "English"
            ):
                overview_blocks.append({"vi": txt_c, "en": core_items[i_c + 1][1]})
                i_c += 2
                continue
            parsed_concept = _parse_concept_line(txt_c)
            if parsed_concept is not None:
                concept_cards.append(parsed_concept)
            else:
                v, e = _split_bilingual(txt_c)
                overview_blocks.append({"vi": v, "en": e})
            i_c += 1

        # Optional Misconception / Worked Example / Quantitative Model (Grades 8 & 9)
        misconception_obj = None
        if L["misconception_raw"]:
            c_vi, c_en = _split_bilingual(L["misconception_raw"][0][1])
            corr_pairs = _pair_bilingual_paragraphs(L["misconception_raw"][1:])
            corr_vi = " ".join(p["vi"] for p in corr_pairs if p["vi"]).strip()
            corr_en = " ".join(p["en"] for p in corr_pairs if p["en"]).strip()
            misconception_obj = {
                "claim": {"vi": c_vi, "en": c_en},
                "correction": {"vi": corr_vi, "en": corr_en},
            }

        worked_obj = None
        if L["worked_raw"]:
            w_pairs = _pair_bilingual_paragraphs(L["worked_raw"])
            if len(w_pairs) >= 2:
                worked_obj = {
                    "problem": w_pairs[0],
                    "solution": {
                        "vi": " ".join(p["vi"] for p in w_pairs[1:] if p["vi"]).strip(),
                        "en": " ".join(p["en"] for p in w_pairs[1:] if p["en"]).strip(),
                    },
                }
            elif len(w_pairs) == 1:
                worked_obj = {"problem": w_pairs[0], "solution": {"vi": "", "en": ""}}

        quant_obj = None
        if L["quant_formula"] or L["quant_raw"]:
            q_pairs = _pair_bilingual_paragraphs(L["quant_raw"])
            desc = q_pairs[0] if q_pairs else {"vi": "", "en": ""}
            expl = q_pairs[1] if len(q_pairs) > 1 else {"vi": "", "en": ""}
            n_vi, n_en = _split_bilingual(L["quant_note"]) if L["quant_note"] else ("", "")
            quant_obj = {
                "description": desc,
                "formula": L["quant_formula"],
                "explanation": expl,
                "table_rows": L["quant_table"],
                "note": {"vi": n_vi, "en": n_en},
            }

        # 03A MCQ
        ak_a_map, ak_a_notes = _parse_ak_a(ak["A"], lno)
        mcq_items: list[dict[str, Any]] = []
        cur_q: dict[str, Any] | None = None
        for st_m, txt_m in L["mcq_raw"]:
            if st_m == "Question":
                if cur_q is not None:
                    mcq_items.append(cur_q)
                qno, q_body = _strip_number_prefix(txt_m)
                assert qno is not None, f"G{grade} L{lno}: bad MCQ prompt {txt_m!r}"
                q_vi, q_en = _split_bilingual(q_body)
                note_vi, note_en = ak_a_notes.get(qno, ("", ""))
                cur_q = {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": q_en,
                    "options": [],
                    "correct_label": ak_a_map[qno],
                    "explanation_vi": note_vi,
                    "explanation_en": note_en,
                }
            elif st_m == "BilingualOption" and cur_q is not None:
                cur_q["options"] = _parse_mcq_options_line(txt_m, lno, cur_q["no"])
        if cur_q is not None:
            mcq_items.append(cur_q)
        assert len(mcq_items) == 20, f"G{grade} L{lno}: expected 20 MCQ, got {len(mcq_items)}"

        matching_codes: list[dict[str, str]] = []
        for raw_code in L["mcq_matching_codes_raw"]:
            mc = re.match(r"^([KLMPR])\s+(.+)$", raw_code.strip())
            if mc:
                c_vi, c_en = _split_bilingual(mc.group(2))
                matching_codes.append({"code": mc.group(1), "vi": c_vi, "en": c_en})

        mcq_data_obj = None
        if L["mcq_data_raw"]:
            mcq_data_paras = []
            for _st_d, txt_d in L["mcq_data_raw"]:
                dv, de = _split_bilingual(txt_d)
                mcq_data_paras.append({"vi": dv, "en": de})
            mcq_data_obj = {
                "title_vi": "Dữ kiện cho câu 16–20",
                "title_en": "Data / Model for Questions 16–20",
                "paragraphs": mcq_data_paras,
            }

        # 03B True/False
        ak_b_line = next(
            (t for st_b, t in ak["B"] if st_b == "Normal" and ("Đ·T" in t or "S·F" in t)), ""
        )
        ak_b_bools = {
            int(n): (val == "Đ·T") for n, val in re.findall(r"\b(\d{1,2})\s+(Đ·T|S·F)", ak_b_line)
        }
        assert len(ak_b_bools) == 10, (
            f"G{grade} L{lno}: expected 10 T/F answers, got {len(ak_b_bools)}"
        )
        ak_b_other = [(st_b, t) for st_b, t in ak["B"] if t != ak_b_line]
        ak_b_expls = _parse_ak_b_corrections(ak_b_other)

        tf_items: list[dict[str, Any]] = []
        for _st_tf, txt_tf in L["tf_raw"]:
            qno, body = _strip_number_prefix(txt_tf)
            assert qno is not None, f"G{grade} L{lno}: bad T/F {txt_tf!r}"
            s_vi, s_en = _split_tf_statement(body)
            is_true = ak_b_bools[qno]
            if qno in ak_b_expls:
                e_vi, e_en = ak_b_expls[qno]
            elif is_true:
                e_vi, e_en = "Nhận định đúng.", "True statement."
            else:
                e_vi, e_en = "Nhận định sai.", "False statement."
            tf_items.append(
                {
                    "no": qno,
                    "statement_vi": s_vi,
                    "statement_en": s_en,
                    "is_true": is_true,
                    "explanation_vi": e_vi,
                    "explanation_en": e_en,
                }
            )
        assert len(tf_items) == 10, f"G{grade} L{lno}: expected 10 T/F items, got {len(tf_items)}"

        tf_data_paras = []
        for _st_d, txt_d in L["tf_data_raw"]:
            dv, de = _split_bilingual(txt_d)
            tf_data_paras.append({"vi": dv, "en": de})
        tf_data_obj = (
            {
                "title_vi": "Dữ kiện cho câu 6–10",
                "title_en": "Data / Model for Statements 6–10",
                "paragraphs": tf_data_paras,
            }
            if tf_data_paras
            else None
        )

        # 03C Short answers
        ak_c_map = _parse_ak_c(ak["C"], lno)
        short_items: list[dict[str, Any]] = []
        for _st_s, txt_s in L["short_raw"]:
            qno, body = _strip_number_prefix(txt_s)
            assert qno is not None, f"G{grade} L{lno}: bad Short {txt_s!r}"
            q_vi, q_en = _split_bilingual(body)
            short_items.append(
                {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": q_en,
                    "answer_vi": ak_c_map[qno]["answer_vi"],
                    "answer_en": ak_c_map[qno]["answer_en"],
                }
            )
        assert len(short_items) == 10, (
            f"G{grade} L{lno}: expected 10 short items, got {len(short_items)}"
        )

        short_data_paras = list(tf_data_paras)
        if quant_obj and quant_obj["formula"]:
            short_data_paras.append(
                {
                    "vi": f"Biểu thức mô hình: {quant_obj['formula']}",
                    "en": f"Model formula: {quant_obj['formula']}",
                }
            )
        short_answer_data = {
            "title_vi": "Dữ kiện số liệu / Mô hình áp dụng cho C6–C9",
            "title_en": "Data / Model Reference for C6–C9",
            "paragraphs": short_data_paras,
        }

        # 03D Extended responses
        ak_d_map, ext_rubric = _parse_ak_d(ak["D"], lno)
        ext_items: list[dict[str, Any]] = []
        for _st_e, txt_e in L["extended_raw"]:
            qno, body = _strip_number_prefix(txt_e)
            assert qno is not None, f"G{grade} L{lno}: bad Extended {txt_e!r}"
            q_vi, q_en = _split_bilingual(body)
            ext_items.append(
                {
                    "no": qno,
                    "question_vi": q_vi,
                    "question_en": q_en,
                    "guidance_vi": ak_d_map[qno]["guidance_vi"],
                    "guidance_en": ak_d_map[qno]["guidance_en"],
                }
            )
        assert len(ext_items) == 5, (
            f"G{grade} L{lno}: expected 5 extended items, got {len(ext_items)}"
        )

        # 04 STEM & Careers
        stem_title_vi, stem_title_en = ("Nhiệm vụ thực tiễn & STEM", "Real-world STEM task")
        stem_body_raw = list(L["stem_raw"])
        if stem_body_raw:
            stem_title_vi, stem_title_en = _split_bilingual(stem_body_raw[0][1])
            stem_body_raw = stem_body_raw[1:]
        stem_paragraphs = _pair_bilingual_paragraphs(stem_body_raw)

        career_vi, career_en = L["career_title"]
        reporting_frame = {
            "title_vi": f"Nghiên cứu & Nghề nghiệp: {career_vi}"
            if career_vi
            else "Nghiên cứu và nghề nghiệp",
            "title_en": f"Research & Careers: {career_en}" if career_en else "Research and careers",
            "paragraphs": _pair_bilingual_paragraphs(L["career_raw"]),
        }

        mcq_instr_vi, mcq_instr_en = _split_bilingual(
            L["mcq_instruction_raw"]
            or "Chọn một đáp án đúng cho mỗi câu. / Choose one correct answer for each question."
        )
        mcq_match_instr = None
        if L["mcq_matching_instruction_raw"]:
            mvi, men = _split_bilingual(L["mcq_matching_instruction_raw"])
            mcq_match_instr = {"vi": mvi, "en": men}
        tf_instr_vi, tf_instr_en = _split_bilingual(
            L["tf_instruction_raw"]
            or "Đánh dấu Đúng hoặc Sai và sửa các nhận định sai. / Mark True or False and correct false statements."
        )
        short_instr = None
        if L["short_instruction_raw"]:
            svi, sen = _split_bilingual(L["short_instruction_raw"])
            short_instr = {"vi": svi, "en": sen}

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
                    "further_explanation": _pair_bilingual_paragraphs(L["further_raw"]),
                    "misconception": misconception_obj,
                    "worked_example": worked_obj,
                    "quantitative_model": quant_obj,
                    "media_resources": L["media_resources"],
                    "reading_note": " · ".join(L["reading_notes"]),
                },
                "practice": {
                    "mcq_instruction": {"vi": mcq_instr_vi, "en": mcq_instr_en},
                    "mcq_matching_instruction": mcq_match_instr,
                    "mcq_matching_codes": matching_codes,
                    "mcq_matching_start_no": 11,
                    "mcq_data": mcq_data_obj,
                    "mcq_data_start_no": 16,
                    "mcq": mcq_items,
                    "true_false_instruction": {"vi": tf_instr_vi, "en": tf_instr_en},
                    "true_false_data": tf_data_obj,
                    "true_false_data_start_no": 6,
                    "true_false": tf_items,
                    "short_answer_instruction": short_instr,
                    "short_answer_data": short_answer_data,
                    "short_answer": short_items,
                    "extended_response": ext_items,
                    "extended_rubric": ext_rubric,
                },
                "stem": {
                    "title_vi": stem_title_vi,
                    "title_en": stem_title_en,
                    "paragraphs": stem_paragraphs,
                    "worksheet_columns": L["stem_worksheet_cols"],
                    "reporting_frame": reporting_frame,
                },
            }
        )

    return {
        "metadata": {
            "grade": grade,
            "textbook_series": "Kết nối tri thức với cuộc sống",
            "title_vi": cfg["title_vi"],
            "title_en": cfg["title_en"],
            "source_file": cfg["docx"],
            "total_lessons": len(structured_lessons),
            "questions_per_lesson": 45,
            "total_questions": len(structured_lessons) * 45,
        },
        "how_to_use": how_to_use,
        "resources_intro": _pair_bilingual_paragraphs(resources_intro_raw),
        "resources": global_resources,
        "lessons": structured_lessons,
    }


def _load_ipa_lookup() -> dict[str, tuple[str, str, str]]:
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
    if IPA_EXTRA_PATH.is_file():
        extra = json.loads(IPA_EXTRA_PATH.read_text(encoding="utf-8"))
        for k, v in extra.items():
            lookup.setdefault(k.strip().lower(), (v, "", ""))
    return lookup


def _capitalize_term(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return cleaned
    if cleaned.startswith(("mRNA", "tRNA", "rRNA", "pH", "DNA", "RNA", "ATP")):
        return cleaned
    return cleaned[0].upper() + cleaned[1:]


def _sync_curriculum(
    grade: int,
    cfg: dict[str, Any],
    book: dict[str, Any],
    ipa_lookup: dict[str, tuple[str, str, str]],
) -> dict[str, Any]:
    cur_path = ROOT / cfg["curriculum_out"]
    existing = json.loads(cur_path.read_text(encoding="utf-8"))
    is_g9_legacy_45 = grade == 9 and int(existing["metadata"].get("total_lessons", 51)) == 45

    old_by_no: dict[int, dict[str, Any]] = {}
    for ch in existing["chapters"]:
        for les in ch["lessons"]:
            old_by_no[int(les["lesson_no"])] = les

    chapters_out: list[dict[str, Any]] = []
    lessons_by_chapter: dict[int, list[dict[str, Any]]] = {}
    for b_les in book["lessons"]:
        lessons_by_chapter.setdefault(int(b_les["chapter_no"]), []).append(b_les)

    missing_ipa: list[str] = []
    max_lesson = cfg["expected_lessons"]

    for ch_no in sorted(cfg["chapter_meta"]):
        code, ch_vi, ch_en, ch_disc = cfg["chapter_meta"][ch_no]
        ch_lessons_out: list[dict[str, Any]] = []

        for b_les in sorted(lessons_by_chapter[ch_no], key=lambda item: item["lesson_no"]):
            lno = int(b_les["lesson_no"])
            if is_g9_legacy_45:
                old_lno = G9_NEW_TO_OLD.get(lno)
                old_les = old_by_no.get(old_lno) if old_lno is not None else None
            else:
                old_les = old_by_no.get(lno)

            merged_terms: list[dict[str, Any]] = []
            seen_en: set[str] = set()

            if old_les is not None:
                for t in old_les.get("glossary_seed", []):
                    key = t["en"].strip().lower()
                    if key in seen_en:
                        continue
                    seen_en.add(key)
                    merged_terms.append(dict(t))

            for v_row in b_les["vocabulary"]:
                en_disp = _capitalize_term(v_row["en"])
                vi_disp = _capitalize_term(v_row["vi"])
                key = en_disp.lower()
                if key in seen_en:
                    continue
                seen_en.add(key)
                ipa, sym, note = ipa_lookup.get(key, ("", "", ""))
                if not ipa:
                    missing_ipa.append(en_disp)
                entry: dict[str, Any] = {"en": en_disp, "vi": vi_disp}
                if ipa:
                    entry["ipa"] = ipa
                if sym:
                    entry["symbol_or_formula"] = sym
                if note:
                    entry["note"] = note
                merged_terms.append(entry)

            # Build valid integration links
            links: list[dict[str, Any]] = []
            if is_g9_legacy_45 and lno in G9_EXTRA_LINKS:
                links = list(G9_EXTRA_LINKS[lno])
            elif old_les is not None:
                for lk in old_les.get("integration_links", []):
                    t_grade = int(lk.get("target_grade", grade))
                    t_no = int(lk["target_lesson_no"])
                    if is_g9_legacy_45 and t_grade == 9:
                        t_no = G9_OLD_TO_NEW.get(t_no, t_no)
                    if t_grade == grade and (t_no == lno or not (1 <= t_no <= max_lesson)):
                        continue
                    new_lk = dict(lk)
                    new_lk["target_lesson_no"] = t_no
                    links.append(new_lk)

            ov = b_les["core_knowledge"]["overview"]
            if ov:
                summary_vi = ov[0]["vi"]
                summary_en = ov[0]["en"]
            elif b_les["core_knowledge"]["extension"]:
                summary_vi = b_les["core_knowledge"]["extension"][0]["vi"]
                summary_en = b_les["core_knowledge"]["extension"][0]["en"]
            else:
                summary_vi = f"Bài {lno}: {b_les['title_vi']} (SGK KHTN {grade} Kết nối tri thức)."
                summary_en = f"Grade {grade} Lesson {lno}: {b_les['title_en']}."

            # Keep Grade 6/8 existing canonical Vietnamese titles or use Word book titles cleanly
            title_vi = (
                old_les["title_vi"]
                if (old_les and not is_g9_legacy_45 and grade in (6, 8))
                else b_les["title_vi"]
            )
            title_en = b_les["title_en"]

            ch_lessons_out.append(
                {
                    "lesson_no": lno,
                    "title_vi": title_vi,
                    "title_en": title_en,
                    "discipline": ch_disc,
                    "is_practical": lno in cfg["practical_lessons"]
                    or "thực hành" in title_vi.lower(),
                    "summary_vi": summary_vi,
                    "summary_en": summary_en,
                    "integration_links": links,
                    "glossary_seed": merged_terms,
                }
            )

        chapters_out.append(
            {
                "chapter_no": ch_no,
                "code": code,
                "title_vi": ch_vi,
                "title_en": ch_en,
                "discipline": ch_disc,
                "lessons": ch_lessons_out,
            }
        )

    assert not missing_ipa, f"Grade {grade}: missing IPA for terms: {sorted(set(missing_ipa))}"

    return {
        "metadata": {
            "grade": grade,
            "textbook_series": "Kết nối tri thức với cuộc sống",
            "legal_basis": [
                "Thông tư 32/2018/TT-BGDĐT (CT GDPT 2018 môn KHTN)",
                "Công văn 5208/BGDĐT-GDPT (Dạy học tích hợp KHTN)",
                "Thông tư 94/2026/TT-BGDĐT (Dạy học song ngữ/tiếng Anh)",
            ],
            "total_chapters": len(chapters_out),
            "total_lessons": sum(len(c["lessons"]) for c in chapters_out),
            "source_book": cfg["docx"],
        },
        "chapters": chapters_out,
    }


def _lint_payload(name: str, payload: dict[str, Any]) -> None:
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    serialized = json.dumps(payload, ensure_ascii=False)
    for rule in rules["deprecated_terms_to_flag"]:
        pat = re.compile(rule["pattern"], re.IGNORECASE)
        matches = pat.findall(serialized)
        if matches:
            raise AssertionError(
                f"{name}: matched deprecated pattern {rule['pattern']!r} -> {matches[:5]}"
            )


def _lint_curriculum(name: str, curriculum: dict[str, Any]) -> None:
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    patterns = [
        re.compile(rule["pattern"], re.IGNORECASE) for rule in rules["deprecated_terms_to_flag"]
    ]
    for ch in curriculum["chapters"]:
        for les in ch["lessons"]:
            texts = [
                les["title_vi"],
                les["title_en"],
                les.get("summary_vi", ""),
                les.get("summary_en", ""),
            ]
            for t in les.get("glossary_seed", []):
                texts.extend([t["en"], t["vi"]])
            joined = "\n".join(texts)
            for pat in patterns:
                matches = pat.findall(joined)
                if matches:
                    raise AssertionError(
                        f"{name} L{les['lesson_no']}: matched deprecated pattern {pat.pattern!r} -> {matches[:5]}"
                    )


def main() -> None:
    ipa_lookup = _load_ipa_lookup()
    for grade in (6, 8, 9):
        cfg = GRADE_CONFIGS[grade]
        book = _parse_docx(grade, cfg)
        curriculum = _sync_curriculum(grade, cfg, book, ipa_lookup)

        _lint_payload(cfg["book_out"], book)
        _lint_curriculum(cfg["curriculum_out"], curriculum)

        (ROOT / cfg["book_out"]).write_text(
            json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        (ROOT / cfg["curriculum_out"]).write_text(
            json.dumps(curriculum, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )

        total_terms = sum(
            len(les["glossary_seed"]) for ch in curriculum["chapters"] for les in ch["lessons"]
        )
        print(
            f"Grade {grade}: wrote {cfg['book_out']} "
            f"({book['metadata']['total_lessons']} lessons, {book['metadata']['total_questions']} Qs, "
            f"{len(book['resources'])} resources) & {cfg['curriculum_out']} "
            f"({curriculum['metadata']['total_chapters']} chapters, {total_terms} terms, 0 missing IPA, 0 lint hits)."
        )


if __name__ == "__main__":
    main()
