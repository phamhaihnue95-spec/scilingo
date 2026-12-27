import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  HelpCircle,
  Languages,
  Lightbulb,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";

import type { BilingualText, LessonRichContent } from "../../api/types";
import { SpeakButton } from "../../components/motion/MotionPrimitives";
import { fireVictoryCelebration } from "../../utils/confetti";
import {
  playCelebrationSound,
  playClickSound,
  playSuccessSound,
  playWrongSound,
} from "../../utils/soundFx";

export type DisplayLangMode = "bilingual" | "vi" | "en";
type MainSectionTab = "vocab" | "core" | "practice" | "stem";
type PracticePartTab = "mcq" | "tf" | "short" | "extended";

interface SavedLessonProgress {
  mcqAnswers: Record<number, string>;
  mcqGraded: boolean;
  tfAnswers: Record<number, boolean>;
  tfGraded: boolean;
  shortAnswers: Record<number, string>;
  extendedAnswers: Record<number, string>;
  stemRows: string[][];
}

const EMPTY_PROGRESS: SavedLessonProgress = {
  mcqAnswers: {},
  mcqGraded: false,
  tfAnswers: {},
  tfGraded: false,
  shortAnswers: {},
  extendedAnswers: {},
  stemRows: [
    ["", "", ""],
    ["", "", ""],
  ],
};

function storageKey(grade: number, lessonNo: number): string {
  return `scilingo_bilingual_lesson_g${grade}_l${lessonNo}`;
}

function loadSavedProgress(grade: number, lessonNo: number, colCount: number): SavedLessonProgress {
  const defaultRows = [
    Array.from({ length: colCount }, () => ""),
    Array.from({ length: colCount }, () => ""),
  ];
  try {
    const raw = localStorage.getItem(storageKey(grade, lessonNo));
    if (!raw) return { ...EMPTY_PROGRESS, stemRows: defaultRows };
    const parsed = JSON.parse(raw) as Partial<SavedLessonProgress>;
    return {
      mcqAnswers: parsed.mcqAnswers ?? {},
      mcqGraded: Boolean(parsed.mcqGraded),
      tfAnswers: parsed.tfAnswers ?? {},
      tfGraded: Boolean(parsed.tfGraded),
      shortAnswers: parsed.shortAnswers ?? {},
      extendedAnswers: parsed.extendedAnswers ?? {},
      stemRows:
        Array.isArray(parsed.stemRows) && parsed.stemRows.length > 0
          ? parsed.stemRows
          : defaultRows,
    };
  } catch {
    return { ...EMPTY_PROGRESS, stemRows: defaultRows };
  }
}

function normalizeShortAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/,/g, ".")
    .replace(/[.;:!?]+$/g, "")
    .replace(/\s+/g, " ");
}

function matchesShortAnswer(input: string, answerVi: string, answerEn: string): boolean {
  const norm = normalizeShortAnswer(input);
  if (!norm) return false;
  const targets = [normalizeShortAnswer(answerVi), normalizeShortAnswer(answerEn)].filter(Boolean);
  return targets.some((t) => t === norm || (norm.length >= 3 && t.includes(norm)));
}

function BilingualBlock({
  text,
  mode,
  viClassName = "text-sm leading-relaxed text-slate-800",
  enClassName = "text-sm leading-relaxed text-teal-800/90 italic",
  withSpeak = false,
}: {
  text: BilingualText;
  mode: DisplayLangMode;
  viClassName?: string;
  enClassName?: string;
  withSpeak?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      {(mode === "bilingual" || mode === "vi") && text.vi && (
        <p className={viClassName}>{text.vi}</p>
      )}
      {(mode === "bilingual" || mode === "en") && text.en && (
        <div className="flex items-start justify-between gap-2">
          <p className={enClassName}>{text.en}</p>
          {withSpeak && text.en.length <= 120 && <SpeakButton termEn={text.en} />}
        </div>
      )}
    </div>
  );
}

interface Props {
  content: LessonRichContent;
  vocabSection: ReactNode;
}

export function BilingualLessonWorkspace({ content, vocabSection }: Props) {
  const colCount = Math.max(3, content.stem.worksheet_columns.length);
  const [langMode, setLangMode] = useState<DisplayLangMode>("bilingual");
  const [activeTab, setActiveTab] = useState<MainSectionTab>("vocab");
  const [practicePart, setPracticePart] = useState<PracticePartTab>("mcq");
  const [progress, setProgress] = useState<SavedLessonProgress>(() =>
    loadSavedProgress(content.grade, content.lesson_no, colCount)
  );
  const [revealedShort, setRevealedShort] = useState<Record<number, boolean>>({});
  const [revealedExt, setRevealedExt] = useState<Record<number, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab("vocab");
    setPracticePart("mcq");
    setProgress(loadSavedProgress(content.grade, content.lesson_no, colCount));
    setRevealedShort({});
    setRevealedExt({});
  }, [content.grade, content.lesson_no, colCount]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(content.grade, content.lesson_no), JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }, [content.grade, content.lesson_no, progress]);

  const mcqScore = useMemo(() => {
    let correct = 0;
    for (const q of content.practice.mcq) {
      if (progress.mcqAnswers[q.no] === q.correct_label) correct += 1;
    }
    return correct;
  }, [content.practice.mcq, progress.mcqAnswers]);

  const tfScore = useMemo(() => {
    let correct = 0;
    for (const q of content.practice.true_false) {
      if (progress.tfAnswers[q.no] === q.is_true) correct += 1;
    }
    return correct;
  }, [content.practice.true_false, progress.tfAnswers]);

  const answeredCount = useMemo(() => {
    const mcqDone = Object.keys(progress.mcqAnswers).length;
    const tfDone = Object.keys(progress.tfAnswers).length;
    const shortDone = Object.values(progress.shortAnswers).filter((v) => v.trim().length > 0).length;
    const extDone = Object.values(progress.extendedAnswers).filter(
      (v) => v.trim().length > 0
    ).length;
    return mcqDone + tfDone + shortDone + extDone;
  }, [progress]);

  const totalPractice =
    content.practice.mcq.length +
    content.practice.true_false.length +
    content.practice.short_answer.length +
    content.practice.extended_response.length;

  const handleSelectMcq = (qNo: number, label: string) => {
    if (progress.mcqGraded) return;
    playClickSound();
    setProgress((prev) => ({
      ...prev,
      mcqAnswers: { ...prev.mcqAnswers, [qNo]: label },
    }));
  };

  const handleGradeMcq = () => {
    setProgress((prev) => ({ ...prev, mcqGraded: true }));
    if (mcqScore >= Math.ceil(content.practice.mcq.length * 0.8)) {
      playCelebrationSound();
      fireVictoryCelebration();
    } else if (mcqScore >= Math.ceil(content.practice.mcq.length * 0.5)) {
      playSuccessSound();
    } else {
      playWrongSound();
    }
  };

  const handleResetMcq = () => {
    playClickSound();
    setProgress((prev) => ({ ...prev, mcqAnswers: {}, mcqGraded: false }));
  };

  const handleSelectTf = (qNo: number, value: boolean) => {
    if (progress.tfGraded) return;
    playClickSound();
    setProgress((prev) => ({
      ...prev,
      tfAnswers: { ...prev.tfAnswers, [qNo]: value },
    }));
  };

  const handleGradeTf = () => {
    setProgress((prev) => ({ ...prev, tfGraded: true }));
    if (tfScore >= 8) {
      playCelebrationSound();
      fireVictoryCelebration();
    } else if (tfScore >= 5) {
      playSuccessSound();
    } else {
      playWrongSound();
    }
  };

  const handleResetTf = () => {
    playClickSound();
    setProgress((prev) => ({ ...prev, tfAnswers: {}, tfGraded: false }));
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      playSuccessSound();
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyStemWorksheet = () => {
    const headers = content.stem.worksheet_columns.map((c) => `${c.vi} / ${c.en}`);
    const lines = [
      `KHTN ${content.grade} - Bài ${content.lesson_no}: ${content.title_vi} (${content.title_en})`,
      `Phiếu thực hành STEM: ${content.stem.title_vi}`,
      "",
      headers.join(" | "),
      ...progress.stemRows
        .filter((row) => row.some((cell) => cell.trim().length > 0))
        .map((row, idx) => `${idx + 1}. ${row.map((c) => c.trim() || "—").join(" | ")}`),
    ];
    void handleCopyText("stem-worksheet", lines.join("\n"));
  };

  const mainTabs: Array<{
    id: MainSectionTab;
    num: string;
    labelVi: string;
    labelEn: string;
    badge?: string;
    icon: typeof BookOpen;
  }> = [
    {
      id: "vocab",
      num: "01",
      labelVi: "Từ vựng & IPA",
      labelEn: "Vocabulary",
      badge: `${content.vocabulary.length} từ khóa`,
      icon: Languages,
    },
    {
      id: "core",
      num: "02",
      labelVi: "Kiến thức cần nhớ",
      labelEn: "Core knowledge",
      badge: `${content.core_knowledge.concepts.length} ý chính`,
      icon: BookOpen,
    },
    {
      id: "practice",
      num: "03",
      labelVi: "Bài tập thực hành",
      labelEn: "Practice",
      badge: `${answeredCount}/${totalPractice} câu`,
      icon: ClipboardCheck,
    },
    {
      id: "stem",
      num: "04",
      labelVi: "Vận dụng, STEM & Nghề",
      labelEn: "STEM & Careers",
      badge: "Phiếu nhóm",
      icon: FlaskConical,
    },
  ];

  const activeTabIndex = mainTabs.findIndex((t) => t.id === activeTab);
  const prevTab = activeTabIndex > 0 ? mainTabs[activeTabIndex - 1] : null;
  const nextTab = activeTabIndex < mainTabs.length - 1 ? mainTabs[activeTabIndex + 1] : null;

  const jumpToTab = (tabId: MainSectionTab) => {
    playClickSound();
    setActiveTab(tabId);
    window.scrollTo({ top: 180, behavior: "smooth" });
  };

  return (
    <div className="space-y-5">
      {/* Prominent 4-Step Bilingual Lesson Roadmap Header */}
      <div className="overflow-hidden rounded-3xl border-2 border-indigo-200 bg-white shadow-md">
        <div className="bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-500 px-5 py-4 text-white">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-900 shadow-sm">
                  <Sparkles className="h-3.5 w-3.5" />
                  Lộ trình bài học song ngữ KHTN {content.grade}
                </span>
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur-sm">
                  {content.kicker_vi} · {content.kicker_en}
                </span>
              </div>
              <p className="text-xs text-sky-50">
                Học lần lượt từ <strong>01 Từ vựng</strong> → <strong>02 Kiến thức cần nhớ</strong>{" "}
                → <strong>03 Bài tập (45 câu)</strong> → <strong>04 Vận dụng, STEM &amp; Nghề</strong>
                .
              </p>
            </div>

            <div
              role="group"
              aria-label="Chế độ hiển thị ngôn ngữ"
              className="inline-flex self-start rounded-xl bg-white/15 p-1 text-xs font-bold backdrop-blur-sm"
            >
              {(
                [
                  { id: "bilingual", label: "Song ngữ VI + EN" },
                  { id: "vi", label: "Tiếng Việt" },
                  { id: "en", label: "English Only" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setLangMode(opt.id);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 transition ${
                    langMode === opt.id
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-white/90 hover:bg-white/15 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 bg-slate-50/80 p-3.5 lg:grid-cols-4">
          {mainTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const completed = idx < activeTabIndex;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playClickSound();
                  setActiveTab(tab.id);
                }}
                className={`relative flex items-start gap-2.5 rounded-2xl border-2 p-3 text-left transition ${
                  active
                    ? "border-indigo-500 bg-white shadow-md ring-2 ring-indigo-200/80"
                    : completed
                      ? "border-teal-200 bg-teal-50/40 hover:border-indigo-300 hover:bg-white"
                      : "border-slate-200 bg-white/90 hover:border-indigo-300 hover:bg-white"
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-xs font-black ${
                    active
                      ? "bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-sm"
                      : completed
                        ? "bg-teal-600 text-white"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider ${
                        active ? "text-indigo-600" : "text-slate-500"
                      }`}
                    >
                      Bước {tab.num}
                    </span>
                    {tab.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active
                            ? "bg-indigo-100 text-indigo-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                    {tab.labelVi}
                  </div>
                  <div className="truncate text-[11px] font-medium text-slate-500">
                    {tab.labelEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: VOCABULARY */}
      {activeTab === "vocab" && (
        <div className="space-y-5">
          {/* Official 5-term lesson table from textbook Section 01 */}
          <section className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
            <div className="border-b border-sky-100 bg-gradient-to-r from-sky-50 to-indigo-50 px-5 py-3.5">
              <h2 className="text-base font-extrabold text-slate-900">
                01. Bảng Từ vựng Trọng tâm Bài {content.lesson_no} / Core Vocabulary Table
              </h2>
              <p className="text-xs text-slate-600">
                5 từ khóa cốt lõi dùng xuyên suốt phần kiến thức, bài tập và báo cáo STEM của bài học.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {content.vocabulary.map((row, idx) => (
                <div
                  key={`${row.en}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-sky-50/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-extrabold text-indigo-700">
                      {idx + 1}
                    </span>
                    <div className="space-y-0.5">
                      {(langMode === "bilingual" || langMode === "en") && (
                        <div className="text-sm font-bold text-slate-900">{row.en}</div>
                      )}
                      {(langMode === "bilingual" || langMode === "vi") && (
                        <div className="text-sm text-teal-800">{row.vi}</div>
                      )}
                      {(row.example_vi || row.example_en) && (
                        <div className="pt-0.5 text-xs text-slate-500">
                          {(langMode === "bilingual" || langMode === "vi") && row.example_vi && (
                            <span>Ví dụ: {row.example_vi}</span>
                          )}
                          {langMode === "bilingual" && row.example_vi && row.example_en && (
                            <span className="mx-1.5 text-slate-300">·</span>
                          )}
                          {(langMode === "bilingual" || langMode === "en") && row.example_en && (
                            <span className="italic text-teal-700/90">{row.example_en}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <SpeakButton termEn={row.en} />
                </div>
              ))}
            </div>
          </section>

          {/* Standardized Unit 1 IUPAC / IPA Term Cards */}
          {vocabSection}
        </div>
      )}

      {/* TAB 2: CORE KNOWLEDGE */}
      {activeTab === "core" && (
        <div className="space-y-5">
          {/* Overview */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wide text-indigo-600">
                  02. Kiến thức cần nhớ · Core Knowledge
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Tổng quan bài học / Lesson Overview
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setActiveTab("practice");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Luyện ngay 45 câu hỏi
              </button>
            </div>
            {content.core_knowledge.overview.length > 0 && (
              <div className="space-y-4 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/50 via-white to-sky-50/50 p-4">
                {content.core_knowledge.overview.map((para, idx) => (
                  <BilingualBlock
                    key={idx}
                    text={para}
                    mode={langMode}
                    viClassName="text-sm leading-7 text-slate-800 sm:text-base"
                    enClassName="text-sm leading-7 text-teal-900/90 sm:text-[15px]"
                  />
                ))}
              </div>
            )}
          </section>

          {/* Concept Cards */}
          {content.core_knowledge.concepts.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Khái niệm cốt lõi / Key Concepts ({content.core_knowledge.concepts.length})
              </h3>
              <div className="grid gap-3.5 md:grid-cols-2">
                {content.core_knowledge.concepts.map((card, idx) => (
                  <div
                    key={`${card.term_en}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {(langMode === "bilingual" || langMode === "vi") && (
                          <div className="text-base font-extrabold text-slate-900">
                            {idx + 1}. {card.term_vi}
                          </div>
                        )}
                        {(langMode === "bilingual" || langMode === "en") && (
                          <div className="text-sm font-bold text-indigo-700">{card.term_en}</div>
                        )}
                      </div>
                      <SpeakButton termEn={card.term_en} />
                    </div>
                    <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                      <BilingualBlock
                        text={{ vi: card.explanation_vi, en: card.explanation_en }}
                        mode={langMode}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Extension Box */}
          {content.core_knowledge.extension.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-orange-50/40 to-white p-5 shadow-sm">
              <div className="mb-2.5 flex items-center gap-2 text-amber-900">
                <Lightbulb className="h-5 w-5 text-amber-600" />
                <h3 className="text-base font-extrabold">Mở rộng &amp; Kết nối / Extension</h3>
              </div>
              <div className="space-y-3">
                {content.core_knowledge.extension.map((para, idx) => (
                  <BilingualBlock
                    key={idx}
                    text={para}
                    mode={langMode}
                    viClassName="text-sm leading-relaxed font-medium text-slate-800"
                    enClassName="text-sm leading-relaxed text-amber-950/85 italic"
                  />
                ))}
              </div>
              {content.core_knowledge.further_explanation &&
                content.core_knowledge.further_explanation.length > 0 && (
                  <div className="mt-3.5 space-y-2 border-t border-amber-200/70 pt-3">
                    <div className="text-xs font-extrabold uppercase tracking-wide text-amber-800">
                      Giải thích thêm &amp; Kiểm tra / Further Explanation
                    </div>
                    {content.core_knowledge.further_explanation.map((para, idx) => (
                      <BilingualBlock
                        key={idx}
                        text={para}
                        mode={langMode}
                        viClassName="text-sm leading-relaxed text-slate-800"
                        enClassName="text-sm leading-relaxed text-amber-950/85 italic"
                      />
                    ))}
                  </div>
                )}
              {content.core_knowledge.reading_note && (
                <div className="mt-3 rounded-lg bg-white/80 px-3 py-1.5 text-xs font-semibold text-amber-900">
                  Đọc thêm / Further reading: {content.core_knowledge.reading_note}
                </div>
              )}
            </section>
          )}

          {/* Misconception & Worked Example (Grades 8 & 9) */}
          {(content.core_knowledge.misconception || content.core_knowledge.worked_example) && (
            <section className="grid gap-4 md:grid-cols-2">
              {content.core_knowledge.misconception && (
                <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/70 to-white p-5 shadow-sm">
                  <div className="mb-2.5 flex items-center gap-2 text-rose-800">
                    <AlertTriangle className="h-5 w-5 text-rose-600" />
                    <h3 className="text-base font-extrabold">Dễ nhầm / Misconception</h3>
                  </div>
                  <div className="rounded-xl border border-rose-200/80 bg-rose-50/80 p-3">
                    <div className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-rose-700">
                      Nhận định dễ sai · Common Error
                    </div>
                    <BilingualBlock
                      text={content.core_knowledge.misconception.claim}
                      mode={langMode}
                      viClassName="text-sm font-bold text-rose-950"
                      enClassName="text-xs text-rose-800 italic"
                    />
                  </div>
                  <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
                      Hiểu đúng · Evidence-Based Correction
                    </div>
                    <BilingualBlock
                      text={content.core_knowledge.misconception.correction}
                      mode={langMode}
                      viClassName="text-sm font-semibold text-emerald-950"
                      enClassName="text-xs text-emerald-800 italic"
                    />
                  </div>
                </div>
              )}

              {content.core_knowledge.worked_example && (
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 to-white p-5 shadow-sm">
                  <div className="mb-2.5 flex items-center gap-2 text-indigo-900">
                    <BookOpen className="h-5 w-5 text-indigo-600" />
                    <h3 className="text-base font-extrabold">
                      Ví dụ có lời giải / Worked Example
                    </h3>
                  </div>
                  <div className="space-y-3">
                    <div className="rounded-xl border border-indigo-100 bg-white p-3">
                      <BilingualBlock
                        text={content.core_knowledge.worked_example.problem}
                        mode={langMode}
                        viClassName="text-sm font-bold text-slate-900"
                        enClassName="text-xs text-indigo-800 italic"
                      />
                    </div>
                    <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                      <div className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-teal-800">
                        Lời giải · Solution
                      </div>
                      <BilingualBlock
                        text={content.core_knowledge.worked_example.solution}
                        mode={langMode}
                        viClassName="text-sm font-semibold text-slate-900"
                        enClassName="text-xs text-teal-800 italic"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Quantitative Model (Grades 8 & 9) */}
          {content.core_knowledge.quantitative_model && (
            <section className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/40 p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sky-950">
                  <Calculator className="h-5 w-5 text-sky-600" />
                  <h3 className="text-base font-extrabold">
                    Mô hình định lượng / Quantitative Model
                  </h3>
                </div>
                {content.core_knowledge.quantitative_model.formula && (
                  <span className="rounded-xl bg-indigo-600 px-3.5 py-1.5 font-mono text-sm font-black text-white shadow-sm">
                    {content.core_knowledge.quantitative_model.formula}
                  </span>
                )}
              </div>
              <div className="space-y-3">
                <BilingualBlock
                  text={content.core_knowledge.quantitative_model.description}
                  mode={langMode}
                />
                {content.core_knowledge.quantitative_model.explanation.vi && (
                  <BilingualBlock
                    text={content.core_knowledge.quantitative_model.explanation}
                    mode={langMode}
                    viClassName="text-xs leading-relaxed text-slate-700"
                    enClassName="text-xs leading-relaxed text-teal-800 italic"
                  />
                )}
                {content.core_knowledge.quantitative_model.table_rows.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full max-w-md border-collapse overflow-hidden rounded-xl border border-sky-200 bg-white text-center text-xs">
                      <tbody>
                        {content.core_knowledge.quantitative_model.table_rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={rIdx === 0 ? "bg-sky-100/80 font-extrabold text-sky-950" : ""}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`border border-sky-200 px-3 py-1.5 font-mono ${
                                  cIdx === 0 ? "bg-sky-100/80 font-extrabold text-sky-950" : ""
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {content.core_knowledge.quantitative_model.note.vi && (
                  <div className="rounded-lg border border-sky-200/80 bg-white/80 px-3 py-2 text-xs text-slate-600">
                    <BilingualBlock
                      text={content.core_knowledge.quantitative_model.note}
                      mode={langMode}
                      viClassName="text-xs font-medium text-slate-700"
                      enClassName="text-[11px] text-slate-500 italic"
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Media, Simulations & Reading */}
          {content.core_knowledge.media_resources.length > 0 && (
            <section className="rounded-2xl border border-teal-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  Video, mô phỏng &amp; bài đọc tham khảo / Simulations &amp; Reading
                </h3>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {content.core_knowledge.media_resources.map((res, idx) => {
                  const inner = (
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        {(langMode === "bilingual" || langMode === "vi") && (
                          <div className="text-sm font-bold text-slate-900">{res.label_vi}</div>
                        )}
                        {(langMode === "bilingual" || langMode === "en") && (
                          <div className="text-xs text-teal-700">{res.label_en}</div>
                        )}
                      </div>
                      {res.url && (
                        <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                      )}
                    </div>
                  );
                  if (res.url) {
                    return (
                      <a
                        key={idx}
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 transition hover:border-teal-400 hover:bg-teal-50"
                      >
                        {inner}
                      </a>
                    );
                  }
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      {inner}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: PRACTICE (45 QUESTIONS) */}
      {activeTab === "practice" && (
        <div className="space-y-4">
          {/* Sub-tabs A / B / C / D */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-4">
            {(
              [
                {
                  id: "mcq",
                  label: "A. Trắc nghiệm",
                  sub: `${Object.keys(progress.mcqAnswers).length}/${content.practice.mcq.length} câu`,
                },
                {
                  id: "tf",
                  label: "B. Đúng / Sai",
                  sub: `${Object.keys(progress.tfAnswers).length}/${content.practice.true_false.length} câu`,
                },
                {
                  id: "short",
                  label: "C. Trả lời ngắn",
                  sub: `${content.practice.short_answer.length} câu`,
                },
                {
                  id: "extended",
                  label: "D. Tự luận",
                  sub: `${content.practice.extended_response.length} câu`,
                },
              ] as const
            ).map((part) => (
              <button
                key={part.id}
                type="button"
                onClick={() => {
                  playClickSound();
                  setPracticePart(part.id);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  practicePart === part.id
                    ? "border-indigo-500 bg-indigo-600 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white"
                }`}
              >
                <div className="text-xs font-extrabold sm:text-sm">{part.label}</div>
                <div
                  className={`text-[11px] font-semibold ${
                    practicePart === part.id ? "text-indigo-100" : "text-slate-500"
                  }`}
                >
                  {part.sub}
                </div>
              </button>
            ))}
          </div>

          {/* PART A: MCQ (20 items) */}
          {practicePart === "mcq" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
                <BilingualBlock
                  text={content.practice.mcq_instruction}
                  mode={langMode}
                  viClassName="text-sm font-bold text-slate-800"
                  enClassName="text-xs font-medium text-indigo-800"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {progress.mcqGraded ? (
                    <>
                      <span className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
                        Điểm: {mcqScore}/{content.practice.mcq.length} (
                        {Math.round((mcqScore / content.practice.mcq.length) * 100)}%)
                      </span>
                      <button
                        type="button"
                        onClick={handleResetMcq}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Làm lại
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGradeMcq}
                      disabled={Object.keys(progress.mcqAnswers).length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Chấm điểm ({Object.keys(progress.mcqAnswers).length}/
                      {content.practice.mcq.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3.5">
                {content.practice.mcq.map((item) => {
                  const chosen = progress.mcqAnswers[item.no];
                  const isCorrect = chosen === item.correct_label;
                  const matchStartNo = content.practice.mcq_matching_start_no ?? 11;
                  const dataStartNo = content.practice.mcq_data_start_no ?? 16;
                  const showMatchingLegend =
                    item.no === matchStartNo &&
                    (content.practice.mcq_matching_codes?.length ?? 0) > 0;
                  const showMcqData = item.no === dataStartNo && Boolean(content.practice.mcq_data);

                  return (
                    <div key={item.no} className="space-y-3">
                      {showMatchingLegend && (
                        <div className="rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-sky-50/60 p-4 shadow-sm">
                          <div className="mb-2 text-xs font-extrabold uppercase tracking-wide text-indigo-800">
                            Bảng mã ghép nối · Matching Code Table (K – R)
                          </div>
                          {content.practice.mcq_matching_instruction && (
                            <div className="mb-3">
                              <BilingualBlock
                                text={content.practice.mcq_matching_instruction}
                                mode={langMode}
                                viClassName="text-xs font-semibold text-slate-700"
                                enClassName="text-xs text-indigo-800 italic"
                              />
                            </div>
                          )}
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {(content.practice.mcq_matching_codes ?? []).map((mc) => (
                              <div
                                key={mc.code}
                                className="flex items-start gap-2 rounded-xl border border-indigo-200/80 bg-white px-3 py-2 text-xs"
                              >
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-black text-white">
                                  {mc.code}
                                </span>
                                <div className="space-y-0.5">
                                  {(langMode === "bilingual" || langMode === "vi") && (
                                    <div className="font-bold text-slate-900">{mc.vi}</div>
                                  )}
                                  {(langMode === "bilingual" || langMode === "en") && (
                                    <div className="text-[11px] italic text-teal-800">{mc.en}</div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {showMcqData && content.practice.mcq_data && (
                        <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/40 p-4 shadow-sm">
                          <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-900">
                            <FileText className="h-4 w-4 text-amber-600" />
                            {content.practice.mcq_data.title_vi} ·{" "}
                            {content.practice.mcq_data.title_en}
                          </div>
                          <div className="space-y-1.5">
                            {content.practice.mcq_data.paragraphs.map((p, idx) => (
                              <BilingualBlock
                                key={idx}
                                text={p}
                                mode={langMode}
                                viClassName="text-sm font-bold text-slate-900"
                                enClassName="text-xs text-amber-900 italic"
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      <div
                        className={`rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${
                          progress.mcqGraded
                            ? isCorrect
                              ? "border-emerald-300 bg-emerald-50/20"
                              : "border-rose-300 bg-rose-50/20"
                            : "border-slate-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            {(langMode === "bilingual" || langMode === "vi") && (
                              <p className="text-sm font-bold text-slate-900">
                                <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-100 text-xs font-extrabold text-indigo-700">
                                  {item.no}
                                </span>
                                {item.question_vi}
                              </p>
                            )}
                            {(langMode === "bilingual" || langMode === "en") && (
                              <p className="text-sm text-teal-800">
                                {langMode === "en" && (
                                  <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-100 text-xs font-extrabold text-indigo-700">
                                    {item.no}
                                  </span>
                                )}
                                {item.question_en}
                              </p>
                            )}
                          </div>
                          {progress.mcqGraded &&
                            (isCorrect ? (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                            ) : (
                              <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                            ))}
                        </div>

                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {item.options.map((opt) => {
                            const selected = chosen === opt.label;
                            const optIsCorrect = opt.label === item.correct_label;
                            let cls =
                              "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40";
                            if (progress.mcqGraded) {
                              if (optIsCorrect) {
                                cls =
                                  "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                              } else if (selected && !optIsCorrect) {
                                cls = "border-rose-400 bg-rose-50 text-rose-900";
                              } else {
                                cls = "border-slate-200 bg-white text-slate-500 opacity-75";
                              }
                            } else if (selected) {
                              cls = "border-indigo-500 bg-indigo-50 text-indigo-950 font-semibold";
                            }
                            return (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => handleSelectMcq(item.no, opt.label)}
                                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition sm:text-sm ${cls}`}
                              >
                                <span
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                                    progress.mcqGraded && optIsCorrect
                                      ? "bg-emerald-600 text-white"
                                      : selected
                                        ? "bg-indigo-600 text-white"
                                        : "bg-white text-slate-700 ring-1 ring-slate-200"
                                  }`}
                                >
                                  {opt.label}
                                </span>
                                <span className="space-y-0.5">
                                  {(langMode === "bilingual" || langMode === "vi") && (
                                    <span className="block">{opt.vi}</span>
                                  )}
                                  {(langMode === "bilingual" || langMode === "en") && (
                                    <span
                                      className={`block ${
                                        langMode === "bilingual"
                                          ? "text-xs text-slate-500 italic"
                                          : ""
                                      }`}
                                    >
                                      {opt.en}
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {progress.mcqGraded && (item.explanation_vi || item.explanation_en) && (
                          <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-800">
                            <span className="font-extrabold text-sky-900">Gợi ý / Note: </span>
                            <BilingualBlock
                              text={{
                                vi: item.explanation_vi ?? "",
                                en: item.explanation_en ?? "",
                              }}
                              mode={langMode}
                              viClassName="inline text-xs font-medium text-slate-800"
                              enClassName="text-xs italic text-teal-800"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!progress.mcqGraded && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleGradeMcq}
                    disabled={Object.keys(progress.mcqAnswers).length === 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white shadow hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Nộp &amp; Chấm điểm 20 câu Trắc nghiệm
                  </button>
                </div>
              )}
            </div>
          )}

          {/* PART B: TRUE / FALSE (10 items) */}
          {practicePart === "tf" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 p-4">
                <BilingualBlock
                  text={content.practice.true_false_instruction}
                  mode={langMode}
                  viClassName="text-sm font-bold text-slate-800"
                  enClassName="text-xs font-medium text-teal-800"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {progress.tfGraded ? (
                    <>
                      <span className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
                        Đúng: {tfScore}/{content.practice.true_false.length}
                      </span>
                      <button
                        type="button"
                        onClick={handleResetTf}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Làm lại
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGradeTf}
                      disabled={Object.keys(progress.tfAnswers).length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-teal-700 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Kiểm tra đáp án ({Object.keys(progress.tfAnswers).length}/
                      {content.practice.true_false.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {content.practice.true_false.map((item) => {
                  const chosen = progress.tfAnswers[item.no];
                  const isCorrect = chosen === item.is_true;
                  const tfDataStartNo = content.practice.true_false_data_start_no ?? 6;
                  const showTfData =
                    item.no === tfDataStartNo && Boolean(content.practice.true_false_data);
                  return (
                    <div key={item.no} className="space-y-3">
                      {showTfData && content.practice.true_false_data && (
                        <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/40 p-4 shadow-sm">
                          <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-900">
                            <FileText className="h-4 w-4 text-amber-600" />
                            {content.practice.true_false_data.title_vi} ·{" "}
                            {content.practice.true_false_data.title_en}
                          </div>
                          <div className="space-y-1.5">
                            {content.practice.true_false_data.paragraphs.map((p, idx) => (
                              <BilingualBlock
                                key={idx}
                                text={p}
                                mode={langMode}
                                viClassName="text-sm font-bold text-slate-900"
                                enClassName="text-xs text-amber-900 italic"
                              />
                            ))}
                          </div>
                        </div>
                      )}
                      <div
                        className={`rounded-2xl border bg-white p-4 shadow-sm ${
                          progress.tfGraded
                            ? isCorrect
                              ? "border-emerald-300 bg-emerald-50/20"
                              : "border-rose-300 bg-rose-50/20"
                            : "border-slate-200"
                        }`}
                      >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          {(langMode === "bilingual" || langMode === "vi") && (
                            <p className="text-sm font-bold text-slate-900">
                              <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-teal-100 text-xs font-extrabold text-teal-800">
                                {item.no}
                              </span>
                              {item.statement_vi}
                            </p>
                          )}
                          {(langMode === "bilingual" || langMode === "en") && (
                            <p className="text-sm text-teal-800">
                              {langMode === "en" && (
                                <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-teal-100 text-xs font-extrabold text-teal-800">
                                  {item.no}
                                </span>
                              )}
                              {item.statement_en}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectTf(item.no, true)}
                            className={`rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition ${
                              chosen === true
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400"
                            }`}
                          >
                            Đúng / True
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectTf(item.no, false)}
                            className={`rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition ${
                              chosen === false
                                ? "border-rose-600 bg-rose-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-400"
                            }`}
                          >
                            Sai / False
                          </button>
                        </div>
                      </div>

                      {progress.tfGraded && (
                        <div
                          className={`mt-3 rounded-xl border p-3 text-xs ${
                            isCorrect
                              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                              : "border-amber-200 bg-amber-50/80 text-amber-950"
                          }`}
                        >
                          <div className="mb-1 font-extrabold">
                            Đáp án: {item.is_true ? "Đúng / True" : "Sai / False"}
                          </div>
                          <BilingualBlock
                            text={{ vi: item.explanation_vi, en: item.explanation_en }}
                            mode={langMode}
                            viClassName="text-xs leading-relaxed"
                            enClassName="text-xs leading-relaxed italic opacity-90"
                          />
                        </div>
                      )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PART C: SHORT ANSWER (10 items + Dataset) */}
          {practicePart === "short" && (
            <div className="space-y-4">
              {content.practice.short_answer_instruction && (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3.5">
                  <BilingualBlock
                    text={content.practice.short_answer_instruction}
                    mode={langMode}
                    viClassName="text-xs font-bold text-slate-800"
                    enClassName="text-xs text-indigo-800 italic"
                  />
                </div>
              )}

              {content.practice.short_answer_data.paragraphs.length > 0 && (
                <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-4 shadow-sm">
                  <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-sky-800">
                    <FileText className="h-4 w-4" />
                    {content.practice.short_answer_data.title_vi} ·{" "}
                    {content.practice.short_answer_data.title_en}
                  </div>
                  <div className="space-y-2">
                    {content.practice.short_answer_data.paragraphs.map((p, idx) => (
                      <BilingualBlock key={idx} text={p} mode={langMode} />
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    const allOpen = content.practice.short_answer.every((q) => revealedShort[q.no]);
                    const next: Record<number, boolean> = {};
                    content.practice.short_answer.forEach((q) => {
                      next[q.no] = !allOpen;
                    });
                    setRevealedShort(next);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {content.practice.short_answer.every((q) => revealedShort[q.no]) ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Ẩn toàn bộ đáp án mẫu
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Hiện toàn bộ đáp án mẫu
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3">
                {content.practice.short_answer.map((item) => {
                  const val = progress.shortAnswers[item.no] ?? "";
                  const isShown = Boolean(revealedShort[item.no]);
                  const matched = matchesShortAnswer(val, item.answer_vi, item.answer_en);
                  return (
                    <div
                      key={item.no}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="space-y-1">
                        {(langMode === "bilingual" || langMode === "vi") && (
                          <p className="text-sm font-bold text-slate-900">
                            <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100 text-xs font-extrabold text-sky-800">
                              C{item.no}
                            </span>
                            {item.question_vi}
                          </p>
                        )}
                        {(langMode === "bilingual" || langMode === "en") && (
                          <p className="text-sm text-teal-800">
                            {langMode === "en" && (
                              <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100 text-xs font-extrabold text-sky-800">
                                C{item.no}
                              </span>
                            )}
                            {item.question_en}
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            setProgress((prev) => ({
                              ...prev,
                              shortAnswers: { ...prev.shortAnswers, [item.no]: e.target.value },
                            }))
                          }
                          placeholder="Nhập câu trả lời của em (VI hoặc EN)..."
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setRevealedShort((prev) => ({
                              ...prev,
                              [item.no]: !prev[item.no],
                            }));
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
                        >
                          {isShown ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn đáp án
                            </>
                          ) : (
                            <>
                              <HelpCircle className="h-3.5 w-3.5" />
                              Xem đáp án mẫu
                            </>
                          )}
                        </button>
                      </div>

                      {isShown && (
                        <div
                          className={`mt-2.5 rounded-xl border p-3 text-xs ${
                            val.trim() && matched
                              ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                              : "border-sky-200 bg-sky-50/70 text-slate-800"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-1.5 font-extrabold">
                            {val.trim() && matched && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            )}
                            <span>Đáp án mẫu / Model answer:</span>
                          </div>
                          <BilingualBlock
                            text={{ vi: item.answer_vi, en: item.answer_en }}
                            mode={langMode}
                            viClassName="text-xs font-semibold text-slate-900"
                            enClassName="text-xs text-teal-800 italic"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PART D: EXTENDED RESPONSE (5 items + Marking Guidance) */}
          {practicePart === "extended" && (
            <div className="space-y-4">
              {content.practice.short_answer_data.paragraphs.length > 0 && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 text-xs">
                  <div className="mb-1 font-extrabold text-sky-900">
                    Dữ kiện tham chiếu cho D1 · Data Reference for D1:
                  </div>
                  {content.practice.short_answer_data.paragraphs.map((p, idx) => (
                    <BilingualBlock
                      key={idx}
                      text={p}
                      mode={langMode}
                      viClassName="text-xs text-slate-800"
                      enClassName="text-xs text-teal-800 italic"
                    />
                  ))}
                </div>
              )}

              {content.practice.extended_rubric && (
                <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-3.5 text-xs">
                  <div className="mb-1 font-extrabold text-violet-900">
                    Tiêu chí chấm tự luận · Marking Rubric:
                  </div>
                  <BilingualBlock
                    text={content.practice.extended_rubric}
                    mode={langMode}
                    viClassName="text-xs font-medium text-slate-800"
                    enClassName="text-xs text-violet-800 italic"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    const allOpen = content.practice.extended_response.every(
                      (q) => revealedExt[q.no]
                    );
                    const next: Record<number, boolean> = {};
                    content.practice.extended_response.forEach((q) => {
                      next[q.no] = !allOpen;
                    });
                    setRevealedExt(next);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {content.practice.extended_response.every((q) => revealedExt[q.no]) ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Ẩn hướng dẫn chấm
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Hiện toàn bộ hướng dẫn chấm
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3.5">
                {content.practice.extended_response.map((item) => {
                  const val = progress.extendedAnswers[item.no] ?? "";
                  const isShown = Boolean(revealedExt[item.no]);
                  return (
                    <div
                      key={item.no}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                    >
                      <div className="space-y-1">
                        {(langMode === "bilingual" || langMode === "vi") && (
                          <p className="text-sm font-bold text-slate-900">
                            <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100 text-xs font-extrabold text-violet-800">
                              D{item.no}
                            </span>
                            {item.question_vi}
                          </p>
                        )}
                        {(langMode === "bilingual" || langMode === "en") && (
                          <p className="text-sm text-teal-800">
                            {langMode === "en" && (
                              <span className="mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100 text-xs font-extrabold text-violet-800">
                                D{item.no}
                              </span>
                            )}
                            {item.question_en}
                          </p>
                        )}
                      </div>

                      <textarea
                        rows={3}
                        value={val}
                        onChange={(e) =>
                          setProgress((prev) => ({
                            ...prev,
                            extendedAnswers: {
                              ...prev.extendedAnswers,
                              [item.no]: e.target.value,
                            },
                          }))
                        }
                        placeholder="Trình bày câu trả lời tự luận của em tại đây (tự động lưu trên máy)..."
                        className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />

                      <div className="mt-2.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setRevealedExt((prev) => ({ ...prev, [item.no]: !prev[item.no] }));
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-extrabold text-violet-800 hover:bg-violet-100"
                        >
                          {isShown ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn hướng dẫn chấm
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Xem hướng dẫn chấm / Marking guidance
                            </>
                          )}
                        </button>
                      </div>

                      {isShown && (
                        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/60 p-3.5">
                          <div className="mb-1 text-xs font-extrabold text-violet-900">
                            Hướng dẫn chấm / Marking guidance:
                          </div>
                          <BilingualBlock
                            text={{ vi: item.guidance_vi, en: item.guidance_en }}
                            mode={langMode}
                            viClassName="text-xs leading-relaxed text-slate-800"
                            enClassName="text-xs leading-relaxed text-violet-900 italic"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: APPLICATION, STEM & CAREERS */}
      {activeTab === "stem" && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-teal-50/40 to-white p-5 shadow-sm sm:p-6">
            <div className="mb-3 flex items-center gap-2 text-emerald-800">
              <FlaskConical className="h-5 w-5" />
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wide">
                  04. Vận dụng, STEM &amp; Hướng nghiệp · Application, STEM &amp; Careers
                </div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {content.stem.title_vi} · {content.stem.title_en}
                </h2>
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-emerald-100 bg-white/90 p-4">
              {content.stem.paragraphs.map((p, idx) => (
                <BilingualBlock
                  key={idx}
                  text={p}
                  mode={langMode}
                  viClassName="text-sm leading-7 text-slate-800 sm:text-base"
                  enClassName="text-sm leading-7 text-teal-900/90"
                />
              ))}
            </div>
          </section>

          {/* Interactive 3-Column Lab & STEM Worksheet */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Phiếu thiết kế thí nghiệm / Investigation Worksheet
                </h3>
                <p className="text-xs text-slate-500">
                  Ghi chép trực tiếp theo nhóm (tự động lưu trên trình duyệt) và sao chép để nộp bài.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setProgress((prev) => ({
                      ...prev,
                      stemRows: [...prev.stemRows, Array.from({ length: colCount }, () => "")],
                    }));
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm dòng
                </button>
                <button
                  type="button"
                  onClick={handleCopyStemWorksheet}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                >
                  {copiedId === "stem-worksheet" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Đã sao chép phiếu!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép phiếu
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse overflow-hidden rounded-xl border border-slate-200 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    {content.stem.worksheet_columns.map((col, idx) => (
                      <th key={idx} className="border border-slate-200 px-3 py-2.5 font-extrabold">
                        <div>{col.vi}</div>
                        <div className="text-[11px] font-medium text-slate-500">{col.en}</div>
                      </th>
                    ))}
                    <th className="w-10 border border-slate-200 px-2 py-2.5 text-center">#</th>
                  </tr>
                </thead>
                <tbody>
                  {progress.stemRows.map((row, rIdx) => (
                    <tr key={rIdx} className="bg-white">
                      {content.stem.worksheet_columns.map((col, cIdx) => (
                        <td key={cIdx} className="border border-slate-200 p-1.5 align-top">
                          <textarea
                            rows={2}
                            value={row[cIdx] ?? ""}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setProgress((prev) => {
                                const rows = prev.stemRows.map((r, i) =>
                                  i === rIdx
                                    ? r.map((cell, j) => (j === cIdx ? nextVal : cell))
                                    : r
                                );
                                return { ...prev, stemRows: rows };
                              });
                            }}
                            placeholder={`${col.vi}...`}
                            className="w-full resize-y rounded-lg border border-transparent bg-slate-50/70 p-2 text-xs text-slate-900 focus:border-emerald-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="border border-slate-200 p-1.5 text-center align-middle">
                        {progress.stemRows.length > 1 && (
                          <button
                            type="button"
                            title="Xóa dòng"
                            onClick={() => {
                              playClickSound();
                              setProgress((prev) => ({
                                ...prev,
                                stemRows: prev.stemRows.filter((_, i) => i !== rIdx),
                              }));
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Reporting Frame */}
          {content.stem.reporting_frame.paragraphs.length > 0 && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 shadow-sm">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-indigo-950">
                  {content.stem.reporting_frame.title_vi} · {content.stem.reporting_frame.title_en}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const frameText = content.stem.reporting_frame.paragraphs
                      .map((p) => `${p.vi}\n${p.en}`)
                      .join("\n\n");
                    void handleCopyText("reporting-frame", frameText);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  {copiedId === "reporting-frame" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép khung báo cáo
                    </>
                  )}
                </button>
              </div>
              <div className="space-y-2 rounded-xl border border-indigo-100 bg-white p-4">
                {content.stem.reporting_frame.paragraphs.map((p, idx) => (
                  <BilingualBlock
                    key={idx}
                    text={p}
                    mode={langMode}
                    viClassName="text-sm font-semibold text-slate-800"
                    enClassName="text-sm text-indigo-800 italic"
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
      {/* Guided 01 -> 02 -> 03 -> 04 Stepper Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-gradient-to-r from-slate-50 via-white to-indigo-50/70 p-4 shadow-sm">
        <div>
          {prevTab ? (
            <button
              type="button"
              onClick={() => jumpToTab(prevTab.id)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại Bước {prevTab.num}: {prevTab.labelVi}
            </button>
          ) : (
            <span className="text-xs font-semibold text-slate-500">
              Bước 01/04 · Hoàn thành từ vựng để chuyển sang Kiến thức cần nhớ
            </span>
          )}
        </div>
        <div>
          {nextTab ? (
            <button
              type="button"
              onClick={() => jumpToTab(nextTab.id)}
              className="btn-tactile inline-flex items-center gap-2 rounded-xl border-indigo-800 bg-gradient-to-r from-indigo-600 to-sky-500 px-4 py-2 text-xs font-extrabold text-white shadow hover:opacity-95 sm:text-sm"
            >
              Tiếp tục Bước {nextTab.num}: {nextTab.labelVi}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3.5 py-2 text-xs font-extrabold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Đã hoàn thành đủ 4 bước của Bài {content.lesson_no}!
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
