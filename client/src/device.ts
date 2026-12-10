/** 모바일/터치 전용 기기면 키보드 안내를 보여주고 true를 반환한다. */
export function blockIfMobile(): boolean {
  const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const isNarrow = window.innerWidth < 700;
  const isMobile = isCoarsePointer && isNarrow;
  if (isMobile) {
    const el = document.getElementById("mobile-block");
    if (el) el.style.display = "flex";
  }
  return isMobile;
}
