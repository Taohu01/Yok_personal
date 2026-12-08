# สกิลของโปรเจกต์สมุดงาน

สกิลทุกตัวของโปรเจกต์นี้อยู่ในโฟลเดอร์นี้ · Claude Code อ่านสกิลจากที่นี่เอง (`.claude/skills/<ชื่อ>/SKILL.md`) เรียกด้วย `/<ชื่อ>`

| สกิล | เรียกด้วย | ใช้ทำอะไร | ที่มา |
|---|---|---|---|
| [bughunt](bughunt/SKILL.md) | `/bughunt` | หาบั๊กแบบ Tester (โหมด UI / Code) · retest · regression · มาตรฐาน UI 3 ระดับอยู่ใน [bughunt/ui-levels.md](bughunt/ui-levels.md) | ไฟล์ `bughunt.skill` |
| [impeccable](impeccable/SKILL.md) | `/impeccable` | ออกแบบ/ปรับหน้าเว็บ: `critique` `audit` `polish` `layout` `typeset` `colorize` `clarify` `adapt` `harden` ฯลฯ (ดูตารางคำสั่งใน SKILL.md) · **ผลตรวจตอนลง: Snyk CRITICAL · Socket 1 alert** — สคริปต์ `scripts/impeccable(.cmd)` ดาวน์โหลดโปรแกรม (.exe) จาก GitHub releases มารัน และคำสั่ง `hooks on` จะเขียน hook ลง `.claude/settings.local.json` ให้รันทุกครั้งที่แก้ไฟล์ · ยังไม่ได้เปิดทั้งสองอย่าง | `npx skills` (`pbakaus/impeccable`) |
| [transitions-dev](transitions-dev/SKILL.md) | `/transitions-dev` | ใส่ transition/animation สำเร็จรูป (dropdown · modal · toast · tabs · accordion · skeleton ฯลฯ) + motion tokens · คำสั่ง `transitions reveal / review / apply / refine` | `npx skills` |
| [transitions-polish](transitions-polish/SKILL.md) | `/transitions-polish` | ปรับ animation ที่มีอยู่แล้วให้เข้ากับ motion tokens (ความเร็ว · easing · ระยะ · stagger) · คำสั่ง `transitions review / polish` | `npx skills` |
| [transitions-ui-generation](transitions-ui-generation/SKILL.md) | `/transitions-ui-generation` | เอฟเฟกต์ "AI กำลังสร้าง UI" (wireframe จุด → UI จริง · สแกน · morph) | `npx skills` |

สกิลตระกูล transitions มาจาก `Jakubantalik/transitions.dev` (ใบอนุญาตอยู่ใน `LICENSE.txt` ของแต่ละโฟลเดอร์) · เวอร์ชันที่ลงไว้จดใน [skills-lock.json](../../skills-lock.json) ที่ root

**โฟลเดอร์ transitions-\* ไม่ขึ้น git** — ใบอนุญาตห้ามเผยแพร่ชุด transitions ทั้งชุดซ้ำ และ repo นี้อาจเป็น public · เครื่องใหม่ลงคืนด้วย `npx skills install` (อ่านจาก `skills-lock.json`) · โค้ดที่เว็บใช้จริงอยู่ที่ `client/src/lib/vendor/` ขึ้น git ได้ (ใบอนุญาตให้ใช้ในผลงานของเราเอง)

## เพิ่มสกิลใหม่

**จาก GitHub (`npx skills`)** — รันที่ root ของโปรเจกต์ (`F:\yok`):

```bash
npx skills add <owner>/<repo> -a claude-code -y              # ทุกสกิลใน repo
npx skills add <owner>/<repo> -s <ชื่อสกิล> -a claude-code -y  # เฉพาะตัว
npx skills install      # เครื่องใหม่: ลงตาม skills-lock.json
npx skills update -p    # อัปเดตสกิลของโปรเจกต์
```

ไฟล์จะลงที่ `.claude/skills/<ชื่อ>/` เอง และอัปเดต `skills-lock.json` · ดูผลตรวจความปลอดภัย (skills.sh audit) ที่ขึ้นตอนลง ก่อนใช้งาน

**จากไฟล์ `.skill`** (คือ zip):
1. แตกไว้ในโฟลเดอร์นี้ ให้ได้ `.claude/skills/<ชื่อ>/SKILL.md` (ห้ามวางไว้ที่ root ของโปรเจกต์)
2. เก็บไฟล์ `.skill` ต้นฉบับไว้ข้างๆ (เช่น `bughunt.skill`) เผื่อแตกใหม่

ทั้งสองแบบ: เพิ่มแถวในตารางด้านบน แล้วเปิด Claude Code ใหม่ (หรือเริ่มแชตใหม่) ให้เห็นสกิล

กฎของโปรเจกต์ใน [CLAUDE.md](../../CLAUDE.md) มาก่อนสกิลเสมอ
