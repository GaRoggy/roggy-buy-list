import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source = await readFile(new URL('../../questions-shelf.js', import.meta.url), 'utf8');
const ownerId = 'synthetic-owner';
const ownerToken = 'synthetic-owner-token';

class Element {
  constructor(tagName = 'div') {
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.className = '';
    this.type = '';
    this.handlers = new Map();
    this.classList = {toggle() {}, add() {}, remove() {}, contains() {return false;}};
    this._text = '';
  }
  set textContent(value) { this._text = String(value ?? ''); this.children = []; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  get innerText() { return this.textContent; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this._text = ''; this.children = [...children]; }
  addEventListener(type, listener) { this.handlers.set(type, listener); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  querySelectorAll(selector) { return selector === 'button' ? this.children.filter(child => child.tagName === 'BUTTON') : []; }
  remove() { this.removed = true; }
  scrollIntoView() {}
}

class Document {
  constructor() {
    this.nodes = new Map();
    this.hidden = false;
    this.tabs = ['general', 'technical', 'vocal', 'confirmations'].map(value => {
      const button = new Element('button');
      button.dataset.questionTab = value;
      return button;
    });
    this.getElementById('questionsPage').hidden = true;
  }
  getElementById(id) {
    if (!this.nodes.has(id)) this.nodes.set(id, new Element('div'));
    return this.nodes.get(id);
  }
  querySelectorAll(selector) { return selector === '[data-question-tab]' ? this.tabs : []; }
  querySelector() { return null; }
  createElement(tagName) { return new Element(tagName); }
  addEventListener() {}
}

function response(payload, status = 200) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}
function makeQuestion(id, category, question) {
  return {id, category, question, topic: 'synthetic test', why_asking: 'Safe fixture only', status: 'pending', created_at: '2026-12-12T12:00:00Z', updated_at: '2026-12-12T12:00:00Z'};
}
function createLearningFixture(rows = []) {
  const records = new Map(rows.map(row => [row.id, {...row}]));
  const calls = [];
  let unavailable = false;
  let holdCategory = null;
  let holdGate = null;
  let heldPendingOnce = false;
  const confirmations = [{confirmation_id: '123e4567-e89b-42d3-a456-426614174099', preview: 'Synthetic approval', tool: 'fixture_tool', risk_level: 'low', expires_in_seconds: 30}];
  const server = {
    records, calls, confirmations,
    set unavailable(value) { unavailable = value; },
    holdPending(category) {
      holdCategory = category;
      heldPendingOnce = false;
      let release;
      const promise = new Promise(resolve => { release = resolve; });
      holdGate = {promise, release};
      return () => { if (holdGate) holdGate.release(); };
    },
    async fetch(input, options = {}) {
      const url = new URL(input, 'http://fixture.local');
      const method = options.method || 'GET';
      const call = {path: url.pathname + url.search, method, authorization: options.headers?.Authorization || ''};
      calls.push(call);
      if (call.authorization !== 'Bearer ' + ownerToken) return response({error: 'fixture owner auth required'}, 403);
      if (url.pathname === '/voice-interactions/active-learning/diagnostics') return response({});
      if (url.pathname === '/voice-interactions/confirmations') return response({items: confirmations, total: confirmations.length});
      if (url.pathname === '/voice-interactions/questions' && method === 'GET') {
        const status = url.searchParams.get('status') || 'pending';
        const category = url.searchParams.get('category') || 'all';
        if (unavailable) return response({error: 'fixture learning service unavailable'}, 503);
        if (status === 'pending' && category === holdCategory && !heldPendingOnce) {
          heldPendingOnce = true;
          await holdGate.promise;
        }
        const matches = [...records.values()].filter(row =>
          (category === 'all' || row.category === category) &&
          (status === 'history' ? row.status !== 'pending' : row.status === 'pending'));
        const pendingCounts = Object.fromEntries(['general', 'technical', 'vocal'].map(key => [key,
          [...records.values()].filter(row => row.category === key && row.status === 'pending').length]));
        return response({items: matches, pending_count: matches.length, pending_counts: pendingCounts});
      }
      const answerMatch = url.pathname.match(/^\/voice-interactions\/questions\/([0-9a-f-]+)\/answer$/i);
      const dismissMatch = url.pathname.match(/^\/voice-interactions\/questions\/([0-9a-f-]+)\/dismiss$/i);
      if (answerMatch && ['POST', 'PUT'].includes(method)) {
        const row = records.get(answerMatch[1]);
        if (!row || (method === 'POST' && row.status !== 'pending')) return response({error: 'not pending'}, 404);
        const body = JSON.parse(options.body || '{}');
        row.answer = body.answer;
        row.status = 'answered';
        row.answer_source = 'website';
        row.learning_status = 'pending';
        row.updated_at = new Date().toISOString();
        return response({id: row.id, status: row.status, learning_status: row.learning_status});
      }
      if (dismissMatch && method === 'POST') {
        const row = records.get(dismissMatch[1]);
        if (!row || row.status !== 'pending') return response({error: 'not pending'}, 404);
        row.status = 'dismissed';
        row.updated_at = new Date().toISOString();
        return response({question_id: row.id, status: row.status});
      }
      return response({error: 'fixture route not found'}, 404);
    },
  };
  return server;
}

function createPage(server) {
  const document = new Document();
  const window = {
    ROGGY_OWNER_USER_ID: ownerId,
    ROGGY_AI_CONFIG: {bridgeUrl: ''},
    roggyGetSession: async () => ({data: {session: {access_token: ownerToken, user: {id: ownerId}}}}),
    addEventListener() {},
    dispatchEvent() {},
  };
  const sandbox = {
    document, window,
    fetch: (input, options) => server.fetch(input, options),
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    CustomEvent: class {constructor(type, init = {}) {this.type = type; this.detail = init.detail;}},
  };
  runInNewContext(source + '\nglobalThis.__shelf = {loadQuestions, setTab};', sandbox, {filename: 'questions-shelf.js'});
  runInNewContext('active = true; authorized = true; diagnosticsLoading = true;', sandbox);
  return {document, shelf: sandbox.__shelf};
}

async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('Timed out waiting for ' + label);
}
function status(page, id = 'questionsShelfStatus') { return page.document.getElementById(id); }
function pending(page) { return page.document.getElementById('questionsPendingList'); }
function history(page) { return page.document.getElementById('questionsHistoryList'); }

const categoryRows = [
  makeQuestion('123e4567-e89b-42d3-a456-426614174001', 'general', 'Which room did you mean?'),
  makeQuestion('123e4567-e89b-42d3-a456-426614174002', 'technical', 'Which indicator did you see?'),
  makeQuestion('123e4567-e89b-42d3-a456-426614174003', 'vocal', 'Did you say cozy or close?'),
];

test('category reads show only their own rows; confirmations stay on the existing approval list', async () => {
  const server = createLearningFixture(categoryRows);
  const page = createPage(server);
  for (const [category, question, suppressed] of [
    ['general', 'Which room did you mean?', ['Which indicator did you see?', 'Did you say cozy or close?']],
    ['technical', 'Which indicator did you see?', ['Which room did you mean?', 'Did you say cozy or close?']],
    ['vocal', 'Did you say cozy or close?', ['Which room did you mean?', 'Which indicator did you see?']],
  ]) {
    page.shelf.setTab(category);
    await waitFor(() => status(page).dataset.state === 'ready' && pending(page).textContent.includes(question), category + ' question');
    assert.ok(pending(page).textContent.includes(question));
    for (const otherQuestion of suppressed) assert.ok(!pending(page).textContent.includes(otherQuestion));
    assert.ok(server.calls.some(call => call.path.includes('status=pending') && call.path.includes('category=' + category)));
  }
  page.shelf.setTab('confirmations');
  await waitFor(() => status(page, 'confirmationsShelfStatus').dataset.state === 'ready', 'confirmation list');
  assert.equal(pending(page).children.length, 0);
  assert.match(page.document.getElementById('confirmationsList').textContent, /Synthetic approval/);
  assert.ok(server.calls.some(call => call.path === '/voice-interactions/confirmations'));
});

test('a tab switch during a pending read immediately loads the newly selected category', async () => {
  const server = createLearningFixture(categoryRows);
  const release = server.holdPending('general');
  const page = createPage(server);
  const firstRead = page.shelf.loadQuestions('general');
  await waitFor(() => server.calls.some(call => call.path.includes('status=pending') && call.path.includes('category=general')), 'initial general read');
  page.shelf.setTab('technical');
  assert.equal(server.calls.filter(call => call.path.includes('status=pending') && call.path.includes('category=technical')).length, 0);
  release();
  await firstRead;
  await waitFor(() => status(page).dataset.state === 'ready' && pending(page).textContent.includes('Which indicator did you see?'), 'selected technical read');
  assert.ok(server.calls.some(call => call.path.includes('status=pending') && call.path.includes('category=technical')));
  assert.ok(!pending(page).textContent.includes('Which room did you mean?'));
});

test('empty, unavailable, and stale results have distinct visible states', async () => {
  const server = createLearningFixture([]);
  const page = createPage(server);
  server.unavailable = true;
  page.shelf.setTab('general');
  await waitFor(() => status(page).dataset.state === 'error', 'first read error');
  assert.equal(status(page).dataset.state, 'error');
  assert.equal(page.document.getElementById('questionsEmpty').hidden, true);
  assert.equal(pending(page).children.length, 0);
  server.unavailable = false;
  page.shelf.loadQuestions('general');
  await waitFor(() => status(page).dataset.state === 'ready', 'true empty result');
  assert.equal(page.document.getElementById('questionsEmpty').hidden, false);
  assert.equal(page.document.getElementById('questionsEmpty').textContent, 'No unanswered questions.');
  server.unavailable = true;
  page.shelf.loadQuestions('general');
  await waitFor(() => status(page).dataset.state === 'error', 'stale empty result');
  assert.match(status(page).textContent, /may be stale/);
  assert.match(page.document.getElementById('questionsEmpty').textContent, /last successful read found no unanswered/);
});

test('typed answer and dismissal persist against the right synthetic question records across reload', async () => {
  const answered = makeQuestion('123e4567-e89b-42d3-a456-426614174011', 'general', 'Which room did you mean?');
  const dismissed = makeQuestion('123e4567-e89b-42d3-a456-426614174012', 'general', 'Was that the lighting you wanted?');
  const server = createLearningFixture([answered, dismissed]);
  const page = createPage(server);
  await page.shelf.loadQuestions('general');
  await waitFor(() => status(page).dataset.state === 'ready' && pending(page).children.length === 2, 'synthetic pending questions');
  const answerCard = pending(page).children.find(card => card.textContent.includes(answered.question));
  const answerForm = answerCard.children.find(child => child.className === 'question-answer-form');
  const input = answerForm.children[0].children[0];
  input.value = 'The bedroom.';
  await answerForm.handlers.get('submit')({preventDefault() {}});
  assert.equal(server.records.get(answered.id).status, 'answered');
  assert.equal(server.records.get(answered.id).answer, 'The bedroom.');
  assert.equal(server.records.get(answered.id).learning_status, 'pending');
  assert.ok(server.calls.some(call => call.method === 'POST' && call.path.endsWith('/questions/' + answered.id + '/answer')));

  const dismissCard = pending(page).children.find(card => card.textContent.includes(dismissed.question));
  const dismissButton = dismissCard.children.find(child => child.className === 'question-card-actions').children[0];
  await dismissButton.handlers.get('click')();
  assert.equal(server.records.get(dismissed.id).status, 'dismissed');
  assert.ok(server.calls.some(call => call.method === 'POST' && call.path.endsWith('/questions/' + dismissed.id + '/dismiss')));

  const reloaded = createPage(server);
  await reloaded.shelf.loadQuestions('general');
  await waitFor(() => status(reloaded).dataset.state === 'ready' && history(reloaded).children.length === 2, 'persisted history after reload');
  assert.equal(pending(reloaded).children.length, 0);
  assert.match(history(reloaded).textContent, /The bedroom\./);
  assert.match(history(reloaded).textContent, /Answer saved; learning analysis pending/);
  assert.match(history(reloaded).textContent, /Dismissed/);
  assert.ok(server.calls.every(call => call.authorization === 'Bearer ' + ownerToken));
});
