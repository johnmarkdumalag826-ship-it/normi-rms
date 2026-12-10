const Course = require('../models/Course');

// A program (course) always belongs to one department, so the department is never stored next to
// a program (that would be the same fact twice — not 3NF). This looks it up instead.
// The list of programs is tiny and rarely changes, so it is kept in memory for a minute.
let cache = null;
let cachedAt = 0;
const TTL_MS = 60 * 1000;

async function courseDepartments() {
  if (!cache || Date.now() - cachedAt > TTL_MS) {
    const courses = await Course.find().select('departmentId').lean();
    cache = new Map(courses.map((c) => [String(c._id), c.departmentId ? String(c.departmentId) : undefined]));
    cachedAt = Date.now();
  }
  return cache;
}

function forgetCourseDepartments() {
  cache = null;
}

// The department of something that has a program and/or a department of its own.
async function departmentOf(thing) {
  if (!thing) return undefined;
  if (thing.courseId) {
    const map = await courseDepartments();
    const dept = map.get(String(thing.courseId));
    if (dept) return dept;
  }
  return thing.departmentId ? String(thing.departmentId) : undefined;
}

module.exports = { departmentOf, courseDepartments, forgetCourseDepartments };
