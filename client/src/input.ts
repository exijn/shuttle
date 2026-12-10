export type ShotKey = "w" | "a" | "s" | "d";
export type SkillKey = "q" | "e";

/** 키보드 입력을 샷 예약용 좌우/깊이 축과 샷 키 입력으로 변환한다. */
export class InputController {
  private up = false;
  private down = false;
  private left = false;
  private right = false;
  private jumpHeld = false;
  private pressQueue: ShotKey[] = [];
  private skillPressQueue: SkillKey[] = [];

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    switch (e.key.toLowerCase()) {
      case "arrowup":
        this.up = true;
        break;
      case "arrowdown":
        this.down = true;
        break;
      case "arrowleft":
        this.left = true;
        break;
      case "arrowright":
        this.right = true;
        break;
      case " ":
        this.jumpHeld = true;
        break;
      case "w":
      case "a":
      case "s":
      case "d":
        if (!e.repeat) this.pressQueue.push(e.key.toLowerCase() as ShotKey);
        break;
      case "q":
      case "e":
        if (!e.repeat) this.skillPressQueue.push(e.key.toLowerCase() as SkillKey);
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    switch (e.key.toLowerCase()) {
      case "arrowup":
        this.up = false;
        break;
      case "arrowdown":
        this.down = false;
        break;
      case "arrowleft":
        this.left = false;
        break;
      case "arrowright":
        this.right = false;
        break;
      case " ":
        this.jumpHeld = false;
        break;
    }
  };

  getAxes(): { lateral: number; depth: number } {
    const lateral = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    const depth = (this.up ? 1 : 0) - (this.down ? 1 : 0);
    return { lateral, depth };
  }

  isJumpHeld(): boolean {
    return this.jumpHeld;
  }

  /** 이번 프레임에 눌린 샷 키들을 꺼낸다(소비형). */
  consumePresses(): ShotKey[] {
    const q = this.pressQueue;
    this.pressQueue = [];
    return q;
  }

  /** 이번 프레임에 눌린 Q/E 스킬 키들을 꺼낸다(소비형). */
  consumeSkillPresses(): SkillKey[] {
    const q = this.skillPressQueue;
    this.skillPressQueue = [];
    return q;
  }
}
