// Draws docs/ERD.svg (requirement 14) and CHECKS the drawing: no two relationship lines may cross,
// and no line may pass through a table it does not belong to. The layout is placed by hand.
//
//   node docs/erd/generate-erd.js
//
// Lines run from the table holding the foreign key (crow's foot = "many") to the table it points
// at (two bars = "exactly one"). A dashed line is an optional link (the key may be empty).
const fs = require('fs');
const path = require('path');

const W = 220; // table width
const ROW = 22;
const HEAD = 30;

// ---- Tables: [x, y, fields]. PK = primary key, FK = foreign key, UK = unique.
const T = {
  DEPARTMENT: [300, 40, ['PK id', 'UK name', 'UK code']],
  COURSE: [920, 60, ['PK id', 'FK departmentId', 'name', 'code']],
  SCHOOL_YEAR: [1740, 200, ['PK id', 'UK name', 'isCurrent']],

  USER_ROLE: [40, 150, ['PK,FK userId', 'PK role']],
  AUDIT_LOG: [40, 270, ['PK id', 'FK userId', 'userName (kept on purpose)', 'role', 'action', 'details', 'ipAddress', 'createdAt']],
  UPLOADED_FILE: [40, 510, ['PK id', 'UK filename', 'originalName', 'size', 'FK uploadedBy', 'createdAt']],
  CONSULTATION: [40, 720, ['PK id', 'FK adviserId', 'FK studentId', 'dateTime', 'topic', 'status', 'meetLink']],
  PANEL_AVAILABILITY: [40, 950, ['PK id', 'FK panelistId', 'dayOfWeek', 'startTime', 'endTime', 'isAvailable']],
  ANNOUNCEMENT: [40, 1300, ['PK id', 'title', 'content', 'authorName', 'category', 'isPinned', 'createdAt']],
  DEFENSE_TYPE: [40, 1560, ['PK id', 'UK name']],

  USER: [450, 410, ['PK id', 'UK email', 'password (hashed)', 'name', 'avatar', 'phone', 'status',
    'FK courseId (program)', 'FK departmentId', '   (only with no program)', 'resetCode (hashed)', 'resetCodeExpires', 'resetCodeAttempts', 'createdAt']],
  RESEARCH_MEMBER: [920, 380, ['PK,FK researchId', 'PK,FK userId', 'position (1 = leader)']],
  RESEARCH: [1390, 410, ['PK id', 'title', 'abstract', 'FK courseId', 'FK schoolYearId', 'FK adviserId', 'status',
    'keywords', 'viewCount', 'downloadCount', 'createdAt', 'updatedAt']],
  RESEARCH_INVITE: [1740, 410, ['PK,FK researchId', 'PK email']],
  PROPOSAL_FILE: [1740, 530, ['PK id', 'FK researchId', 'name', 'url', 'size', 'category', 'uploadedAt']],

  RESEARCH_VERSION: [920, 580, ['PK id', 'FK researchId', 'versionNumber', 'type', 'title', 'abstract', 'fileUrl', 'fileName',
    'annotatedFileUrl', 'FK submittedBy', 'submittedAt']],
  CHAPTER_REVIEW: [1160, 700, ['PK,FK versionId', 'PK chapter', 'status', 'feedback', 'lastUpdated']],
  RESEARCH_COMMENT: [920, 960, ['PK id', 'FK versionId', 'FK parentId', 'FK authorId', 'authorRole', 'chapter', 'text',
    'anchor', 'resolved', 'FK resolvedBy', 'commentAt']],
  SYSTEM_NOTIFICATION: [920, 1330, ['PK id', 'FK userId', 'title', 'message', 'type', 'read',
    'FK researchId', 'FK versionId', 'FK commentId', 'createdAt']],
  SCHEDULE_PANEL: [660, 1620, ['PK,FK scheduleId', 'PK,FK userId']],
  SCHEDULE: [920, 1780, ['PK id', 'FK researchId', 'FK studentId', 'FK roomId', 'date', 'startTime', 'endTime', 'type', 'status']],
  EVALUATION: [660, 2080, ['PK id', 'FK scheduleId', 'FK panelistId', 'score1', 'score2', 'score3', 'score4',
    'comment', 'recommendation', 'createdAt']],
  ROOM: [1250, 2080, ['PK id', 'name', 'location', 'capacity']],
};

// USER is drawn taller than its fields need, to leave room for its many lines.
const EXTRA_HEIGHT = { USER: 490 - (HEAD + 14 * ROW + 10) };
const box = (name) => {
  const [x, y, fields] = T[name];
  return { x, y, w: W, h: HEAD + fields.length * ROW + 10 + (EXTRA_HEIGHT[name] || 0) };
};

// ---- Relationships: [from (holds the key), to, label, points, optional?]
// Points are the corners of the line, from the "from" table's edge to the "to" table's edge.
const R = [
  ['COURSE', 'DEPARTMENT', 'belongs to', [[920, 90], [520, 90]]],
  ['USER', 'COURSE', 'program', [[620, 410], [620, 150], [920, 150]], true],
  ['USER', 'DEPARTMENT', 'department', [[480, 410], [480, 146]], true],
  ['RESEARCH', 'COURSE', 'program', [[1450, 410], [1450, 120], [1140, 120]]],
  ['RESEARCH', 'SCHOOL_YEAR', 'school year', [[1560, 410], [1560, 250], [1740, 250]]],
  ['USER_ROLE', 'USER', 'holds', [[260, 192], [370, 192], [370, 430], [450, 430]]],
  ['AUDIT_LOG', 'USER', 'done by', [[260, 470], [450, 470]]],
  ['UPLOADED_FILE', 'USER', 'uploaded by', [[260, 560], [450, 560]]],
  ['CONSULTATION', 'USER', 'adviser', [[260, 760], [450, 760]]],
  ['CONSULTATION', 'USER', 'student', [[260, 840], [450, 840]]],
  ['PANEL_AVAILABILITY', 'USER', 'panel member', [[260, 1000], [410, 1000], [410, 880], [450, 880]]],
  ['RESEARCH_MEMBER', 'USER', 'student', [[920, 430], [670, 430]]],
  ['RESEARCH_MEMBER', 'RESEARCH', 'of', [[1140, 430], [1390, 430]]],
  ['RESEARCH', 'USER', 'adviser', [[1390, 530], [670, 530]], true],
  ['RESEARCH_INVITE', 'RESEARCH', 'invited to', [[1740, 460], [1610, 460]]],
  ['PROPOSAL_FILE', 'RESEARCH', 'sent with', [[1740, 580], [1610, 580]]],
  ['RESEARCH_VERSION', 'RESEARCH', 'version of', [[1140, 620], [1390, 620]]],
  ['RESEARCH_VERSION', 'USER', 'sent by', [[920, 620], [670, 620]], true],
  ['CHAPTER_REVIEW', 'RESEARCH_VERSION', 'of', [[1160, 760], [1140, 760]]],
  ['RESEARCH_COMMENT', 'RESEARCH_VERSION', 'on', [[1030, 960], [1030, 862]]],
  ['RESEARCH_COMMENT', 'USER', 'author', [[920, 1100], [660, 1100], [660, 900]]],
  ['SYSTEM_NOTIFICATION', 'RESEARCH_COMMENT', 'about', [[1030, 1330], [1030, 1242]], true],
  ['SYSTEM_NOTIFICATION', 'RESEARCH_VERSION', 'about', [[1140, 1400], [1260, 1400], [1260, 900], [1100, 900], [1100, 862]], true],
  ['SYSTEM_NOTIFICATION', 'RESEARCH', 'about', [[1140, 1500], [1550, 1500], [1550, 714]], true],
  ['SYSTEM_NOTIFICATION', 'USER', 'for', [[920, 1500], [630, 1500], [630, 900]]],
  ['SCHEDULE_PANEL', 'USER', 'panel member', [[660, 1660], [595, 1660], [595, 900]]],
  ['SCHEDULE_PANEL', 'SCHEDULE', 'sits on', [[880, 1680], [980, 1680], [980, 1780]]],
  ['SCHEDULE', 'USER', 'student (title hearing)', [[920, 1900], [560, 1900], [560, 900]], true],
  ['SCHEDULE', 'RESEARCH', 'defense of', [[1140, 1850], [1650, 1850], [1650, 690], [1610, 690]], true],
  ['SCHEDULE', 'ROOM', 'in', [[1100, 2018], [1100, 2130], [1250, 2130]]],
  ['EVALUATION', 'SCHEDULE', 'scores', [[880, 2120], [1030, 2120], [1030, 2018]]],
  ['EVALUATION', 'USER', 'panel member', [[660, 2200], [525, 2200], [525, 900]]],
];
// A reply points at the comment it answers: drawn as an arc (requirement 8).
const SELF = { table: 'RESEARCH_COMMENT', label: 'reply to', y1: 1010, y2: 1070 };

// ---- Checks ----
const problems = [];
const segs = [];
R.forEach(([from, to, label, pts], i) => {
  const fb = box(from);
  const tb = box(to);
  const onEdge = (p, b) => (p[0] === b.x || p[0] === b.x + b.w) && p[1] >= b.y && p[1] <= b.y + b.h
    || (p[1] === b.y || p[1] === b.y + b.h) && p[0] >= b.x && p[0] <= b.x + b.w;
  if (!onEdge(pts[0], fb)) problems.push(`${from} -> ${to}: the line does not start on ${from}'s edge`);
  if (!onEdge(pts[pts.length - 1], tb)) problems.push(`${from} -> ${to}: the line does not end on ${to}'s edge`);
  for (let k = 0; k < pts.length - 1; k += 1) {
    const [a, b] = [pts[k], pts[k + 1]];
    if (a[0] !== b[0] && a[1] !== b[1]) problems.push(`${from} -> ${to}: a part of the line is not straight across or down`);
    segs.push({ i, a, b, name: `${from} -> ${to} (${label})` });
  }
});
const between = (v, p, q) => v > Math.min(p, q) && v < Math.max(p, q);
const cross = (s, t) => {
  const sv = s.a[0] === s.b[0];
  const tv = t.a[0] === t.b[0];
  if (sv === tv) {
    // parallel: overlapping on the same line?
    if (sv && s.a[0] === t.a[0]) return Math.max(Math.min(s.a[1], s.b[1]), Math.min(t.a[1], t.b[1])) < Math.min(Math.max(s.a[1], s.b[1]), Math.max(t.a[1], t.b[1]));
    if (!sv && s.a[1] === t.a[1]) return Math.max(Math.min(s.a[0], s.b[0]), Math.min(t.a[0], t.b[0])) < Math.min(Math.max(s.a[0], s.b[0]), Math.max(t.a[0], t.b[0]));
    return false;
  }
  const [v, h] = sv ? [s, t] : [t, s];
  return between(v.a[0], h.a[0], h.b[0]) && between(h.a[1], v.a[1], v.b[1])
    || (v.a[0] === h.a[0] || v.a[0] === h.b[0]) && between(h.a[1], v.a[1], v.b[1]) && false;
};
for (let p = 0; p < segs.length; p += 1) {
  for (let q = p + 1; q < segs.length; q += 1) {
    if (segs[p].i !== segs[q].i && cross(segs[p], segs[q])) problems.push(`lines cross: ${segs[p].name}  X  ${segs[q].name}`);
  }
}
for (const s of segs) {
  for (const name of Object.keys(T)) {
    const b = box(name);
    const inside = (x, y) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
    const steps = 40;
    for (let k = 1; k < steps; k += 1) {
      const x = s.a[0] + ((s.b[0] - s.a[0]) * k) / steps;
      const y = s.a[1] + ((s.b[1] - s.a[1]) * k) / steps;
      if (inside(x, y)) { problems.push(`line runs through ${name}: ${s.name}`); break; }
    }
  }
}
const names = Object.keys(T);
for (let p = 0; p < names.length; p += 1) {
  for (let q = p + 1; q < names.length; q += 1) {
    const a = box(names[p]);
    const b = box(names[q]);
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) problems.push(`tables overlap: ${names[p]} and ${names[q]}`);
  }
}

if (problems.length) {
  console.error('The ERD layout has problems:\n  ' + problems.join('\n  '));
  process.exit(1);
}

// ---- Draw ----
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const width = Math.max(...names.map((n) => box(n).x + W)) + 40;
const height = Math.max(...names.map((n) => box(n).y + box(n).h)) + 90;
const out = [];
out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Segoe UI, Arial, sans-serif">`);
out.push(`<defs>
  <marker id="many" viewBox="0 0 16 16" refX="0" refY="8" markerWidth="16" markerHeight="16" orient="auto" markerUnits="userSpaceOnUse">
    <path d="M0 1 L14 8 M0 15 L14 8 M0 8 L14 8" stroke="#334155" stroke-width="1.4" fill="none"/>
  </marker>
  <marker id="one" viewBox="0 0 16 16" refX="15" refY="8" markerWidth="16" markerHeight="16" orient="auto" markerUnits="userSpaceOnUse">
    <path d="M6 1 L6 15 M10 1 L10 15" stroke="#334155" stroke-width="1.4" fill="none"/>
  </marker>
</defs>`);
out.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
out.push(`<text x="40" y="${height - 50}" font-size="15" font-weight="700" fill="#0f172a">NORMI RMS — database design (3NF)</text>`);
out.push(`<text x="40" y="${height - 28}" font-size="13" fill="#334155">Crow's foot = many, two bars = exactly one. Dashed = optional link. PK primary key, FK foreign key, UK unique. No lines cross.</text>`);

for (const [from, to, label, pts, optional] of R) {
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
  out.push(`<path d="${d}" fill="none" stroke="#334155" stroke-width="1.6"${optional ? ' stroke-dasharray="7 5"' : ''} marker-start="url(#many)" marker-end="url(#one)"/>`);
  // Label on the longest part of the line
  let best = 0;
  for (let k = 1; k < pts.length - 1; k += 1) {
    const len = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    if (len(pts[k], pts[k + 1]) > len(pts[best], pts[best + 1])) best = k;
  }
  const [a, b] = [pts[best], pts[best + 1]];
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const tw = label.length * 6.4 + 8;
  out.push(`<rect x="${mx - tw / 2}" y="${my - 9}" width="${tw}" height="16" rx="3" fill="#ffffff"/>`);
  out.push(`<text x="${mx}" y="${my + 3}" font-size="11.5" text-anchor="middle" fill="#475569" font-style="italic">${esc(label)}</text>`);
}
{
  const b = box(SELF.table);
  const x = b.x + b.w;
  out.push(`<path d="M${x} ${SELF.y1} C${x + 70} ${SELF.y1} ${x + 70} ${SELF.y2} ${x} ${SELF.y2}" fill="none" stroke="#334155" stroke-width="1.6" stroke-dasharray="7 5" marker-start="url(#many)" marker-end="url(#one)"/>`);
  out.push(`<text x="${x + 56}" y="${(SELF.y1 + SELF.y2) / 2 + 4}" font-size="11.5" fill="#475569" font-style="italic">${SELF.label}</text>`);
}

for (const name of names) {
  const b = box(name);
  const fields = T[name][2];
  out.push(`<g>`);
  out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#f8fafc" stroke="#1e3a8a" stroke-width="1.6"/>`);
  out.push(`<path d="M${b.x} ${b.y + 6} a6 6 0 0 1 6 -6 h${b.w - 12} a6 6 0 0 1 6 6 v${HEAD - 6} h-${b.w} z" fill="#1e3a8a"/>`);
  out.push(`<text x="${b.x + b.w / 2}" y="${b.y + 20}" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(name)}</text>`);
  fields.forEach((f, k) => {
    const m = /^(PK,FK|PK|FK|UK) (.*)$/.exec(f);
    const y = b.y + HEAD + 17 + k * ROW;
    if (m) {
      out.push(`<text x="${b.x + 8}" y="${y}" font-size="10.5" font-weight="700" fill="${m[1].startsWith('PK') ? '#b45309' : m[1] === 'UK' ? '#047857' : '#1d4ed8'}">${m[1]}</text>`);
      out.push(`<text x="${b.x + 56}" y="${y}" font-size="12.5" fill="#0f172a">${esc(m[2])}</text>`);
    } else {
      out.push(`<text x="${b.x + 56}" y="${y}" font-size="12.5" fill="#0f172a">${esc(f)}</text>`);
    }
  });
  out.push(`</g>`);
}
out.push('</svg>');

const target = path.join(__dirname, '..', 'ERD.svg');
fs.writeFileSync(target, out.join('\n') + '\n');
console.log(`Checked ${R.length + 1} relationships and ${names.length} tables: no crossing lines, no line through a table.`);
console.log(`Saved ${target}`);
