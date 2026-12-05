// Builds docs/handoff/tracker/index.html from tasks.json, tracker.css and tracker.js.
// Run: node docs/handoff/tracker/build.js
// Note: this writes every task as "To do". The published tracker keeps the live statuses,
// so only rebuild and republish when the task list itself changes, and carry statuses over.
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const src = JSON.parse(fs.readFileSync(path.join(dir, 'tasks.json'), 'utf8'));
const css = fs.readFileSync(path.join(dir, 'tracker.css'), 'utf8');
const js = fs.readFileSync(path.join(dir, 'tracker.js'), 'utf8');

const statusFile = path.join(dir, 'status.json');
const saved = fs.existsSync(statusFile) ? JSON.parse(fs.readFileSync(statusFile, 'utf8')) : {};
const state = {
  updated: new Date().toISOString(),
  briefs: src.briefs.map(b => ({ id: b.id, file: b.file, title: b.title, goal: b.goal })),
  tasks: src.briefs.flatMap(b => b.tasks.map(([id, title, size, model, deps, owner]) =>
    ({ id, brief: b.id, title, size, model, deps, owner, status: (saved[id] || [])[0] || 'todo', note: (saved[id] || [])[1] || '' })))
};

const ids = new Set(state.tasks.map(t => t.id));
if (ids.size !== state.tasks.length) throw new Error('duplicate task id');
state.tasks.forEach(t => t.deps.forEach(d => { if (!ids.has(d)) throw new Error(t.id + ' depends on unknown ' + d); }));
if (/<\/style/i.test(css) || /<\/script/i.test(js)) throw new Error('css/js must not contain a closing tag');

const fonts = '<link id="fonts" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap">';
const html = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Cattleitics Project Tracker</title>' + fonts +
  '<style id="css">' + css + '</style></head><body><div id="root"></div>' +
  '<script id="state" type="application/json">' + JSON.stringify(state).replace(/</g, '\\u003c') + '</script>' +
  '<script id="app">' + js + '</script></body></html>';

fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log('Built index.html with ' + state.tasks.length + ' tasks in ' + state.briefs.length + ' briefs');
