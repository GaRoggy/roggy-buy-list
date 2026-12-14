import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root=new URL('../../',import.meta.url);
const [html,app,script,styles,manifest,worker]=await Promise.all([
  readFile(new URL('index.html',root),'utf8'),readFile(new URL('app.js',root),'utf8'),
  readFile(new URL('questions-shelf.js',root),'utf8'),readFile(new URL('questions-shelf.css',root),'utf8'),
  readFile(new URL('scripts/static-files.mjs',root),'utf8'),readFile(new URL('sw.js',root),'utf8'),
]);

test('Layne questions shelf is owner-scoped, asynchronous, bounded and connected to existing approvals',()=>{
  assert.match(html,/data-page="questions"[^>]*>.*Layne’s Questions/s);
  assert.match(html,/id="questionsPage"/);
  assert.match(html,/data-question-tab="general"[^>]*>General Questions/);
  assert.match(html,/data-question-tab="technical"[^>]*>Technical Questions/);
  assert.match(html,/data-question-tab="vocal"[^>]*>Vocal Questions/);
  assert.match(html,/data-question-tab="confirmations"/);
  assert.match(html,/id="questionsHistoryList"/);
  assert.match(html,/id="technicalQuestionsMetrics"/);
  assert.match(html,/id="confirmationsList"/);
  assert.match(html,/questions-shelf\.js\?v=9/);
  assert.match(html,/questions-shelf\.css\?v=5/);
  assert.match(html,/<script src="vendor\/supabase-js-v2\.120\.0\.js"><\/script>/);
  assert.doesNotMatch(html,/supabase-js@/);
  assert.match(manifest,/vendor\/supabase-js-v2\.120\.0\.js/);
  assert.match(manifest,/SUPABASE-JS-LICENSE\.txt/);
  assert.match(worker,/vendor\/supabase-js-v2\.120\.0\.js/);
  assert.match(worker,/const CACHE='roggy-lists-v\d+';/);
  assert.match(manifest,/'questions-shelf\.js', 'questions-shelf\.css'/);
  assert.match(worker,/questions-shelf\.js\?v=9/);
  assert.match(worker,/questions-shelf\.css\?v=5/);
  assert.match(app,/data-open-questions-confirmations/);
  assert.match(script,/session\.user\?\.id\s*!==\s*window\.ROGGY_OWNER_USER_ID/);
  assert.ok(script.includes("category=' + encodeURIComponent(category) + '&limit=50'"),
    'pending reads include the selected category and bounded page size');
  assert.match(script,/Object\.prototype\.hasOwnProperty\.call\(summary, key\)/,
    'missing runtime metrics are reported as unavailable instead of zero');
  assert.match(script,/Unavailable in the running LocalAgent diagnostics response/);
  assert.match(script,/item\.category === 'technical' \? 'Technical learning'/);
  assert.match(script,/Operational evidence Layne used/);
  assert.match(script,/Environmental investigation and uncertainty/);
  assert.match(script,/sensor reported/);
  assert.match(script,/Unvalidated sequence candidate/);
  assert.match(script,/method:\s*editing\s*\?\s*'PUT'\s*:\s*'POST'/);
  assert.match(script,/method:\s*'DELETE'/);
  assert.match(script,/window\.smartHomeFetch\(`\/confirmations\/\$\{encodeURIComponent/);
  assert.match(script,/layne-confirmation-settled/);
  assert.doesNotMatch(script,/roggyLayneCommand|\/commands|\/execute|\/dispatch/,
    'question answers are data for learning and cannot enter action execution');
  assert.match(styles,/\.questions-shelf-tabs/);
  assert.match(styles,/\.question-answer-form/);
});
