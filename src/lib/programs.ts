export const ACADEMIC_PROGRAM_LABELS: Record<string, string> = {
  a_level: "A-Level",
  ap: "AP",
  ib: "IB",
  mainland_gaokao: "国内普高",
};

export const ALLOWED_ACADEMIC_PROGRAMS = [
  "a_level",
  "ap",
  "ib",
  "mainland_gaokao",
] as const;

export function formatAcademicProgram(code: string | null | undefined): string {
  if (!code) return "暂无资料";
  return ACADEMIC_PROGRAM_LABELS[code] || code;
}
