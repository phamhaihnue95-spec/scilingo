import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  FlaskConical,
  LayoutGrid,
  Link2,
  ListOrdered,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";

import { api } from "../../api/client";
import type {
  AuthSession,
  CurriculumTreeResponse,
  Discipline,
  GradeBookResources,
  GradeLevel,
} from "../../api/types";
import { ScienceAmbientParticles } from "../../components/motion/MotionPrimitives";
import {
  DISCIPLINE_3D_ICON,
  GRADE_3D_ICON,
  Icon3D,
  LottieSticker,
  type Icon3DName,
} from "../../components/visuals/ScienceVisuals";
import { GRADE_INFO, GRADE_LESSON_COUNTS, VALID_GRADES } from "../../utils/grades";
import { playClickSound } from "../../utils/soundFx";
import { CurriculumQuestMap } from "./CurriculumQuestMap";
import { DisciplineBadge } from "./DisciplineBadge";

interface Props {
  session?: AuthSession | null;
  grade: GradeLevel;
  onGradeChange?: (grade: GradeLevel) => void;
  onSelectLesson: (lessonNo: number, grade?: GradeLevel) => void;
  onOpenStudyPack?: () => void;
  onOpenGames?: (
    game?: "lightning" | "iupac" | "sequence" | "scidex" | "leaderboard"
  ) => void;
}

const CHAPTER_ACCENT: Record<Discipline, { headerBg: string; cardHover: string; badge: string }> = {
  general_lab: {
    headerBg: "bg-gradient-to-r from-violet-50 via-fuchsia-50 to-white border-b border-violet-100",
    cardHover: "hover:border-violet-400 hover:bg-violet-50/40",
    badge: "bg-violet-100 text-violet-800",
  },
  chemistry: {
    headerBg: "bg-gradient-to-r from-amber-50 via-orange-50 to-white border-b border-orange-100",
    cardHover: "hover:border-orange-400 hover:bg-orange-50/40",
    badge: "bg-orange-100 text-orange-800",
  },
  physics: {
    headerBg: "bg-gradient-to-r from-sky-50 via-cyan-50 to-white border-b border-sky-100",
    cardHover: "hover:border-sky-400 hover:bg-sky-50/40",
    badge: "bg-sky-100 text-sky-800",
  },
  biology: {
    headerBg: "bg-gradient-to-r from-emerald-50 via-teal-50 to-white border-b border-emerald-100",
    cardHover: "hover:border-emerald-400 hover:bg-emerald-50/40",
    badge: "bg-emerald-100 text-emerald-800",
  },
};

const DISCIPLINE_BASE_TABS: Array<{ id: "all" | Discipline; label: string; icon: Icon3DName }> = [
  { id: "all", label: "Tất cả", icon: "compass" },
  { id: "general_lab", label: "Phòng thí nghiệm", icon: DISCIPLINE_3D_ICON.general_lab },
  { id: "chemistry", label: "Hóa học (IUPAC)", icon: DISCIPLINE_3D_ICON.chemistry },
  { id: "physics", label: "Vật lí (SI)", icon: DISCIPLINE_3D_ICON.physics },
  { id: "biology", label: "Sinh học", icon: DISCIPLINE_3D_ICON.biology },
];

export function CurriculumMapPage({
  session,
  grade,
  onGradeChange,
  onSelectLesson,
  onOpenStudyPack,
  onOpenGames,
}: Props) {
  const [tree, setTree] = useState<CurriculumTreeResponse | null>(null);
  const [gradeResources, setGradeResources] = useState<GradeBookResources | null>(null);
  const [showResourcesDrawer, setShowResourcesDrawer] = useState(false);
  const [discipline, setDiscipline] = useState<"all" | Discipline>("all");
  const [viewMode, setViewMode] = useState<"quest" | "grid">("quest");
  const [lessonStars, setLessonStars] = useState<Record<number, number>>({});
  const [filterText, setFilterText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const gradeInfo = GRADE_INFO[grade];
  const expectedLessons = GRADE_LESSON_COUNTS[grade];

  useEffect(() => {
    if (!session) {
      setLessonStars({});
      return;
    }
    let active = true;
    api
      .getGamification()
      .then((summary) => {
        if (!active) return;
        const stars: Record<number, number> = {};
        for (const attempt of summary.recent_attempts) {
          if ((attempt.grade ?? 8) !== grade) continue;
          const ratio = Math.min(1, Math.max(0, attempt.score / 10));
          const earned = ratio >= 0.85 ? 3 : ratio >= 0.65 ? 2 : attempt.score > 0 ? 1 : 0;
          if (earned > (stars[attempt.lesson_no] ?? 0)) {
            stars[attempt.lesson_no] = earned;
          }
        }
        setLessonStars(stars);
      })
      .catch(() => {
        if (active) setLessonStars({});
      });
    return () => {
      active = false;
    };
  }, [session, grade]);

  useEffect(() => {
    let active = true;
    setGradeResources(null);
    setShowResourcesDrawer(false);
    if (grade !== 7) return;
    api
      .getGradeResources(grade)
      .then((res) => {
        if (active) setGradeResources(res);
      })
      .catch(() => {
        if (active) setGradeResources(null);
      });
    return () => {
      active = false;
    };
  }, [grade]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getChapters(discipline === "all" ? undefined : discipline, grade)
      .then((data) => {
        if (!active) return;
        setTree(data);
        setError(null);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [discipline, grade]);

  const filteredChapters = useMemo(() => {
    if (!tree) return [];
    const needle = filterText.trim().toLowerCase();
    if (!needle) return tree.chapters;

    return tree.chapters
      .map((ch) => ({
        ...ch,
        lessons: ch.lessons.filter(
          (l) =>
            String(l.lesson_no) === needle ||
            l.title_vi.toLowerCase().includes(needle) ||
            l.title_en.toLowerCase().includes(needle)
        ),
      }))
      .filter((ch) => ch.lessons.length > 0);
  }, [tree, filterText]);

  return (
    <div className="space-y-6">
      {/* Hero Summary Card */}
      <section
        className={`aurora-hero relative overflow-hidden rounded-3xl bg-gradient-to-br p-6 text-white shadow-lg sm:p-7 ${gradeInfo.gradient}`}
      >
        <ScienceAmbientParticles />
        <div className="pointer-events-none absolute -right-10 -top-12 h-52 w-52 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-14 left-1/3 h-44 w-44 rounded-full bg-amber-300/25 blur-2xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full bg-white/20 px-3.5 py-1 text-xs font-bold text-white backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-200" />
              <span>Trường THCS Cầu Giấy B · Giáo viên Phạm Thị Hải</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Bản đồ Chương trình Tiếng Anh KHTN {grade}
            </h1>
            <p className="max-w-2xl text-sm text-sky-50">
              Trọn bộ <strong>{expectedLessons} bài học</strong> KHTN {grade} SGK Kết nối tri thức:{" "}
              {gradeInfo.focusVi}.
            </p>

            {onGradeChange && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {VALID_GRADES.map((g) => {
                  const active = grade === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onGradeChange(g)}
                      className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                        active
                          ? "bg-white text-indigo-700 shadow"
                          : g === 7
                            ? "bg-amber-300/95 text-slate-900 shadow-sm ring-2 ring-white/80 hover:bg-amber-200"
                            : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      <Icon3D name={GRADE_3D_ICON[g]} size={16} />
                      <span>{GRADE_INFO[g].label}</span>
                      {g === 7 && (
                        <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-white">
                          Mới
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:items-end">
            <div className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-1.5 backdrop-blur-sm">
              <LottieSticker name="owl" fallbackIcon="owl" size={38} />
              <div className="text-left">
                <div className="text-[11px] font-bold uppercase text-amber-100">
                  Khám phá KHTN {grade}
                </div>
                <div className="text-xs font-extrabold text-white">Chuẩn IUPAC &amp; SI Quốc tế</div>
              </div>
              <LottieSticker name="rocket" fallbackIcon="rocket" size={34} />
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                { value: tree?.total_lessons ?? expectedLessons, label: `Bài Lớp ${grade}` },
                { value: "189", label: "Bài THCS 6–9" },
                { value: "920+", label: "Từ vựng IPA" },
              ].map((stat) => (
                <motion.div
                  key={stat.label}
                  whileHover={{ y: -4, scale: 1.04 }}
                  transition={{ type: "spring", stiffness: 360, damping: 22 }}
                  className="rounded-2xl bg-white/20 px-4 py-3 backdrop-blur-sm"
                >
                  <div className="text-2xl font-extrabold">{stat.value}</div>
                  <div className="text-xs font-medium text-sky-50">{stat.label}</div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {grade !== 7 && onGradeChange && (
        <motion.section
          whileHover={{ y: -2 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
          className="relative overflow-hidden rounded-3xl border-2 border-sky-300 bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-500 p-4 text-white shadow-lg sm:px-6 sm:py-5"
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-amber-300/25 blur-2xl" />
          <div className="relative flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 p-1.5 shadow-inner backdrop-blur-sm">
                <Icon3D name="atom" size={36} float />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-900 shadow-sm">
                    Mới phát hành · Khối 7
                  </span>
                  <h2 className="text-base font-black text-white sm:text-lg">
                    Trọn bộ 42 Bài học Song ngữ KHTN 7 (Lộ trình 01 → 04 &amp; 1.890 câu hỏi)
                  </h2>
                </div>
                <p className="mt-1 text-xs text-sky-50">
                  Mỗi bài gồm đủ <strong>01 Từ vựng</strong> → <strong>02 Kiến thức &amp; Mở rộng</strong>{" "}
                  → <strong>03 45 câu tự luyện (A–D, Đúng/Sai, Trả lời ngắn, Tự luận)</strong> →{" "}
                  <strong>04 STEM &amp; Hướng nghiệp</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGradeChange(7)}
              className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-amber-500 bg-amber-300 px-4 py-2.5 text-xs font-black text-slate-900 shadow hover:bg-amber-200 sm:text-sm"
            >
              Mở Khối 7 ngay
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </motion.section>
      )}

      {gradeResources && (
        <section className="overflow-hidden rounded-3xl border-2 border-indigo-300 bg-white shadow-lg">
          <div className="relative overflow-hidden bg-gradient-to-r from-indigo-700 via-sky-600 to-teal-500 p-5 text-white sm:p-6">
            <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-300/25 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-12 left-1/4 h-36 w-36 rounded-full bg-white/15 blur-2xl" />

            <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-3 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-900 shadow-sm">
                    <Sparkles className="h-3.5 w-3.5" />
                    Thiết kế mới · Sách Song ngữ KHTN {gradeResources.grade}
                  </span>
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                    Mở đầu + Chương I → Chương X
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                    {gradeResources.title_vi}
                  </h2>
                  <p className="mt-1 text-xs text-sky-50 sm:text-sm">
                    Học bám sát tiến trình <strong>SGK Kết nối tri thức</strong> với 4 bước tương tác
                    trong mỗi bài học (chuyển đổi tức thì <strong>Song ngữ / Tiếng Việt / English</strong>):
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                  {[
                    "01 Từ vựng & IPA",
                    "02 Kiến thức & Mô phỏng",
                    "03 45 Bài tập A–D + Đáp án",
                    "04 Vận dụng, STEM & Nghề",
                  ].map((stepLabel, idx) => (
                    <span
                      key={stepLabel}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-white ring-1 ring-white/30 backdrop-blur-sm"
                    >
                      {stepLabel}
                      {idx < 3 && <span className="ml-0.5 text-amber-200">→</span>}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:items-end">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-white/20 px-3 py-2 backdrop-blur-sm">
                    <div className="text-lg font-black">{gradeResources.total_lessons}</div>
                    <div className="text-[10px] font-bold text-sky-50">Bài song ngữ</div>
                  </div>
                  <div className="rounded-2xl bg-white/20 px-3 py-2 backdrop-blur-sm">
                    <div className="text-lg font-black">
                      {gradeResources.total_questions.toLocaleString("vi-VN")}
                    </div>
                    <div className="text-[10px] font-bold text-sky-50">Câu hỏi A–D</div>
                  </div>
                  <div className="rounded-2xl bg-white/20 px-3 py-2 backdrop-blur-sm">
                    <div className="text-lg font-black">{gradeResources.resources.length}</div>
                    <div className="text-[10px] font-bold text-sky-50">Nguồn quốc tế</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      onSelectLesson(1, grade);
                    }}
                    className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border-amber-500 bg-amber-300 px-4 py-2.5 text-xs font-black text-slate-900 shadow hover:bg-amber-200 sm:text-sm"
                  >
                    Bắt đầu học Bài 1
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowResourcesDrawer((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/40 bg-white/15 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-sm hover:bg-white/25"
                  >
                    Hướng dẫn &amp; {gradeResources.resources.length} nguồn học liệu
                    {showResourcesDrawer ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {showResourcesDrawer && (
            <div className="space-y-4 border-t border-sky-200/80 bg-white/95 p-5">
              {gradeResources.how_to_use.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-indigo-700">
                    Hướng dẫn sử dụng / How to use
                  </h3>
                  <div className="grid gap-2.5 md:grid-cols-3">
                    {gradeResources.how_to_use.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                      >
                        <p className="font-medium text-slate-800">{item.vi}</p>
                        <p className="mt-1 italic text-slate-500">{item.en}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {gradeResources.resources.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-teal-700">
                    Nguồn học liệu chuẩn hóa &amp; Mô phỏng quốc tế (PhET, ACS, RSC, Oak, OpenSciEd)
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {gradeResources.resources.map((res, idx) =>
                      res.url ? (
                        <a
                          key={idx}
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs transition hover:border-teal-400 hover:bg-teal-50/40"
                        >
                          <div>
                            <div className="font-bold text-slate-800">{res.label_vi}</div>
                            <div className="text-[11px] text-teal-700">{res.label_en}</div>
                          </div>
                          <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                        </a>
                      ) : (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        >
                          <div className="font-bold text-slate-800">{res.label_vi}</div>
                          <div className="text-[11px] text-slate-500">{res.label_en}</div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {onOpenStudyPack && (
        <motion.section
          whileHover={{ y: -2 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
          className="holo-card flex flex-col items-start justify-between gap-4 rounded-2xl border border-fuchsia-200 bg-gradient-to-r from-fuchsia-50 via-indigo-50 to-sky-50 p-4 shadow-sm sm:flex-row sm:items-center sm:px-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/15 to-indigo-500/20 p-1 shadow-inner">
              <Icon3D name="books" size={36} float />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-fuchsia-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  Mới cập nhật
                </span>
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Bộ Đề Học &amp; Từ điển Khoa học 16 Units (The English Dictionary for SCIENCE)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Trọn bộ 16 chuyên đề (920 thuật ngữ chuẩn IPA) với thẻ lật Flashcard, nghe phát âm và
                bài thi thử 10% / 50% / 100% tiếng Anh.
              </p>
            </div>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onOpenStudyPack}
            className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-indigo-800 bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow hover:opacity-95 sm:text-sm"
          >
            Mở Bộ Đề 16 Units
            <ArrowRight className="h-4 w-4" />
          </motion.button>
        </motion.section>
      )}

      {onOpenGames && (
        <motion.section
          whileHover={{ y: -2 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
          className="holo-card flex flex-col items-start justify-between gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 p-4 shadow-sm sm:flex-row sm:items-center sm:px-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 to-rose-500/20 p-1 shadow-inner">
              <Icon3D name="video_game" size={36} float />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  Trò chơi mới
                </span>
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Đấu Trường Trò Chơi KHTN 6–9 (Chớp Nhoáng 60s, IUPAC, Tháp Sắp Xếp &amp; SciDex 16)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Thi đua nối 920 thuật ngữ IPA trong 60 giây hoặc phá bẫy danh pháp TT 32/2018 &amp;
                pha chế công thức để nhận XP và huy hiệu hiếm!
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onOpenGames("lightning")}
              className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-amber-700 bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:opacity-95"
            >
              <Zap className="h-3.5 w-3.5" />
              Nối Cặp 60s
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onOpenGames("iupac")}
              className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-rose-700 bg-gradient-to-r from-rose-500 to-fuchsia-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:opacity-95"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Phòng Pha Chế IUPAC
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onOpenGames("sequence")}
              className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-emerald-700 bg-gradient-to-r from-emerald-500 to-teal-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:opacity-95"
            >
              <ListOrdered className="h-3.5 w-3.5" />
              Tháp Sắp Xếp
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onOpenGames("scidex")}
              className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-indigo-700 bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:opacity-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              SciDex 16
            </motion.button>
          </div>
        </motion.section>
      )}

      {/* Filter & Quick Jump Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-sky-100 bg-white/95 p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {DISCIPLINE_BASE_TABS.map((tab) => {
            const active = discipline === tab.id;
            const label =
              tab.id === "all" ? `Tất cả (${expectedLessons} bài)` : tab.label;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playClickSound();
                  setDiscipline(tab.id);
                }}
                className={`relative rounded-xl px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  active ? "text-white" : "bg-slate-100 text-slate-700 hover:bg-sky-50"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="discipline-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-500 shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Icon3D name={tab.icon} size={16} />
                  <span>{label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {/* View Mode Toggle: Quest Map SVG vs Classic Grid */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: "quest" as const, label: "Phiêu lưu SVG", icon: Compass },
                { id: "grid" as const, label: "Danh sách Lưới", icon: LayoutGrid },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setViewMode(mode.id);
                  }}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold transition-colors ${
                    active ? "text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="map-view-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-500 shadow-sm"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{mode.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-sky-500" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Tìm số bài (vd: 8) hoặc tên bài..."
              className="w-full rounded-xl border border-sky-200 bg-sky-50/40 py-1.5 pl-9 pr-3 text-sm focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
        </div>
      </div>

      {/* Loading / Error */}
      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải bản đồ {expectedLessons} bài KHTN {grade}...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          Không thể kết nối Backend API ({error}). Nếu đang chạy bản GitHub Pages + Render Free,
          server Backend có thể đang khởi động lại (~30–50 giây) hoặc chưa cấu hình biến{" "}
          <code>VITE_API_BASE_URL</code>.
        </div>
      )}

      {/* Quest Map or Chapter Grid */}
      {!loading && !error && viewMode === "quest" && (
        <CurriculumQuestMap
          chapters={filteredChapters}
          lessonStars={lessonStars}
          onSelectLesson={onSelectLesson}
        />
      )}

      {!loading && !error && viewMode === "grid" && (
        <div className="space-y-5">
          {filteredChapters.map((chapter) => {
            const accent = CHAPTER_ACCENT[chapter.discipline] ?? CHAPTER_ACCENT.general_lab;
            return (
              <section
                key={chapter.id}
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-sm"
              >
                <div
                  className={`flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between ${accent.headerBg}`}
                >
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">{chapter.title_vi}</h2>
                    <p className="text-xs font-semibold text-slate-500">{chapter.title_en}</p>
                  </div>
                  <DisciplineBadge discipline={chapter.discipline} />
                </div>

                <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {chapter.lessons.map((lesson, idx) => {
                    const cardAccent = CHAPTER_ACCENT[lesson.discipline] ?? accent;
                    return (
                      <motion.button
                        key={lesson.id}
                        type="button"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2) }}
                        whileHover={{ y: -4, scale: 1.015 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => onSelectLesson(lesson.lesson_no)}
                        className={`group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:shadow-md ${cardAccent.cardHover}`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${cardAccent.badge}`}
                            >
                              <BookOpen className="h-3 w-3" />
                              Bài {lesson.lesson_no}
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {lesson.is_practical && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-100 px-2 py-0.5 text-[11px] font-bold text-fuchsia-800">
                                  <FlaskConical className="h-3 w-3" />
                                  Thực hành
                                </span>
                              )}
                              {lesson.has_rich_content && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-500 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                                  <Sparkles className="h-2.5 w-2.5" />
                                  4 bước · 45 BT
                                </span>
                              )}
                            </div>
                          </div>
                          <h3 className="font-bold text-slate-900 group-hover:text-indigo-700">
                            {lesson.title_vi}
                          </h3>
                          <p className="text-xs font-medium text-slate-500">{lesson.title_en}</p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                          <span>{lesson.term_count} thuật ngữ chuẩn</span>
                          {lesson.integration_count > 0 && (
                            <span className="inline-flex items-center gap-1 font-bold text-sky-700">
                              <Link2 className="h-3 w-3" />
                              {lesson.integration_count} liên kết
                            </span>
                          )}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
