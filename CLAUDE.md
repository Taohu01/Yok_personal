# สมุดงาน — กฎสำหรับ Claude

เว็บช่วยงานส่วนตัว (React 19 · Vite · Tailwind v4 · Express 5 · node:sqlite) · ตอบผู้ใช้เป็นภาษาไทย

## สกิล

สกิลของโปรเจกต์อยู่ที่ [.claude/skills/](.claude/skills/) — **อ่านรายการและวิธีเพิ่มสกิลจาก [.claude/skills/README.md](.claude/skills/README.md)**
สกิลใหม่ลงในโฟลเดอร์นั้นเท่านั้น ห้ามวางไว้ที่ root: จาก GitHub ใช้ `npx skills add <owner>/<repo> -a claude-code -y` (จดเวอร์ชันใน `skills-lock.json`) · ไฟล์ `.skill` แตกไว้ในนั้น · ลงแล้วเพิ่มแถวในตารางของ README นั้นด้วย

## เลขเวอร์ชัน — ทุกครั้งที่ push

ทุกครั้งที่เอางานขึ้น git ต้องอัปเดตเลขเวอร์ชัน (semver) ตามขนาดของงาน ไม่ต้องถามผู้ใช้ว่าเอาเลขไหน แต่บอกว่าเลือกเลขอะไร:

| ขนาดงาน | เลข | ตัวอย่าง |
|---|---|---|
| แก้บั๊ก · ปรับเล็กน้อย | patch `x.y.Z` | 1.4.0 → 1.4.1 |
| ฟีเจอร์ใหม่ | minor `x.Y.0` | 1.3.0 → 1.4.0 |
| เปลี่ยนใหญ่ / ออกแบบใหม่ / ของเดิมใช้ไม่ได้ | major `X.0.0` | 1.9.0 → 2.0.0 |

ขั้นตอน:

```bash
npm version X.Y.Z --no-git-tag-version        # แก้ package.json + package-lock.json
git commit -am "Release X.Y.Z"
git tag -a vX.Y.Z -m "X.Y.Z"
git push origin main main:dev main:prod vX.Y.Z
git branch -f dev main && git branch -f prod main
```

เลขเวอร์ชันแสดงบนเว็บ (ข้างชื่อ "สมุดงาน" ที่แถบเมนู) อ่านจาก `package.json` ตอน build — `npm version` อย่างเดียวพอ ไม่ต้องแก้ที่อื่น

## ห้ามขึ้น git

repo อาจเป็น public — ห้าม commit ข้อมูลจริงของร้าน:
- `data/` (ฐานข้อมูล · ไฟล์ที่อัปโหลด · ชุดภาษา OCR) · `server/test/fixtures/` · `ไฟล์ทดลอง/` · ภาพหน้าจอ
- ในเทสต์ใช้ข้อมูลสมมติ ห้ามใช้เลขใบ Inv / ชื่อสาขา / เลขพัสดุ / ชื่อพนักงานจริง
- commit / push เฉพาะเมื่อผู้ใช้สั่ง

## ทดสอบ

`npm test` (node --test) · ทดสอบหน้าเว็บด้วยเซิร์ฟเวอร์แยกและฐานข้อมูลทดลอง:
`PORT=3002 YOK_DB=<โฟลเดอร์ชั่วคราว>/t.db YOK_NO_BROWSER=1 node server/index.js`
