const $ = id => document.getElementById(id);
let active = false;
let authorized = false;
let tab = 'general';
let refreshTimer = null;
let questionsLoading = false;
let confirmationsLoading = false;
let questionGeneration = 0;
let questionAuthEpoch = 0;
const isCurrentQuestionView = view => active && authorized && view.epoch === questionAuthEpoch &&
  view.generation === questionGeneration && view.category === tab;

let confirmationGeneration = 0;
let counts = {general: 0, technical: 0, vocal: 0, confirmations: 0};

const bridge = () => String(window.ROGGY_AI_CONFIG?.bridgeUrl || '').replace(/\/$/, '');
function setStatus(id, value, state = 'ready') {
  const target = $(id);
  if (target) { target.textContent = value; target.dataset.state = state; }
}
function node(tag, value, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value != null) element.textContent = String(value);
  return element;
}
function time(value) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? 'Time unavailable' :
    new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(date);
}
function questionShelfRequestError(status) {
  let message;
  switch (status) {
    case 401: case 403:
      message = 'Sign in with the owner account to review Layne’s private questions.'; break;
    case 409: case 412:
      message = 'This question or answer changed. Refresh before trying again.'; break;
    case 404: case 410:
      message = 'This question or review action is no longer available. Refresh the shelf.'; break;
    case 400: case 422:
      message = 'Layne could not accept this request. Check your answer and try again.'; break;
    case 429:
      message = 'Layne is busy. Wait a moment before trying again.'; break;
    case 503: case 504:
      message = 'Layne’s question service is unavailable right now. Try again when it is back online.'; break;
    default:
      message = 'Layne could not complete this request. Refresh the shelf and try again.';
  }
  const error = new Error(message);
  error.status = status;
  return error;
}
async function request(path, options = {}, view = null) {
  let result;
  try { result = await window.roggyGetSession?.(); }
  catch { throw questionShelfRequestError(503); }
  const session = result?.data?.session;
  if (!session?.access_token || session.user?.id !== window.ROGGY_OWNER_USER_ID) {
    throw questionShelfRequestError(401);
  }
  if (view && !isCurrentQuestionView(view)) throw questionShelfRequestError(409);
  const url = `${bridge()}/voice-interactions${path}`;
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {Authorization: `Bearer ${session.access_token}`,
        ...(options.body ? {'Content-Type': 'application/json'} : {}), ...(options.headers || {})},
      cache: 'no-store', redirect: 'error',
    });
  } catch { throw questionShelfRequestError(503); }
  if (!response || !response.ok) throw questionShelfRequestError(response?.status);
  if (response.status === 204) return null;
  let payload;
  try { payload = await response.json(); }
  catch { throw questionShelfRequestError(502); }
  return payload;
}
function updateCounts(next = {}) {
  for (const key of ['general', 'technical', 'vocal', 'confirmations']) {
    if (next[key] !== undefined) counts[key] = Math.max(0, Number(next[key]) || 0);
  }
  for (const [key, id] of [['general', 'generalTabCount'], ['technical', 'technicalTabCount'],
    ['vocal', 'vocalTabCount'], ['confirmations', 'confirmationTabCount']]) {
    const badge = $(id);
    if (!badge) continue;
    badge.textContent = String(counts[key]);
    badge.hidden = counts[key] === 0;
  }
  const total = counts.general + counts.technical + counts.vocal + counts.confirmations;
  for (const id of ['layneQuestionsCount', 'questionsShelfCount']) {
    const badge = $(id);
    if (!badge) continue;
    badge.textContent = String(total);
    badge.hidden = total === 0;
  }
}
function setTab(next) {
  const selectedTab = ['general', 'technical', 'vocal', 'confirmations'].includes(next) ? next : 'general';
  if (selectedTab !== tab) { questionGeneration++; confirmationGeneration++; }
  tab = selectedTab;
  document.querySelectorAll('[data-question-tab]').forEach(button => {
    const selected = button.dataset.questionTab === tab;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', String(selected));
  });
  $('questionsTabPanel').hidden = tab === 'confirmations';
  $('confirmationsTabPanel').hidden = tab !== 'confirmations';
  if ($('technicalQuestionsMetrics')) $('technicalQuestionsMetrics').hidden = tab !== 'technical';
  $('questionsTabPanel').setAttribute('aria-label', `${tab === 'technical' ? 'Technical' : tab === 'vocal' ? 'Vocal' : 'General'} learning questions`);
  if (!active || !authorized) return;
  if (tab === 'confirmations') loadConfirmations(); else loadQuestions(tab);
}
const ownerQuestionActionView = () => ({epoch: questionAuthEpoch, generation: questionGeneration, category: tab});
async function maySettleOwnerQuestionAction(view) {
  if (!isCurrentQuestionView(view)) return false;
  let session;
  try { session = (await window.roggyGetSession?.())?.data?.session; } catch { return false; }
  if (!isCurrentQuestionView(view)) return false;
  if (!session?.access_token || session.user?.id !== window.ROGGY_OWNER_USER_ID) {
    setAuthorized(false);
    return false;
  }
  return true;
}
function questionForm(item, {editing = false} = {}) {
  const view = ownerQuestionActionView();
  const form = document.createElement('form');
  form.className = editing ? 'question-edit-form' : 'question-answer-form';
  const label = node('label', editing ? 'Edit your answer' : 'Your answer');
  const input = document.createElement(editing ? 'textarea' : 'input');
  input.required = true;
  input.maxLength = 1200;
  if (editing) { input.rows = 3; input.value = item.answer || ''; input.placeholder = 'Explain it in your own words…'; }
  else { input.type = 'text'; input.autocomplete = 'off'; input.placeholder = 'Answer in your own words…'; }
  label.append(input);
  const submit = node('button', editing ? 'Save edit' : 'Send answer', 'primary');
  submit.type = 'submit';
  if (editing) {
    const cancel = node('button', 'Cancel', 'secondary'); cancel.type = 'button';
    cancel.addEventListener('click', () => form.remove());
    form.append(label, submit, cancel);
  } else form.append(label, submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const answer = input.value.trim();
    if (!answer || !isCurrentQuestionView(view)) return;
    submit.disabled = true;
    try {
      await request(`/questions/${encodeURIComponent(item.id)}/answer`, {
        method: editing ? 'PUT' : 'POST', body: JSON.stringify({answer}),
      }, view);
      if (!await maySettleOwnerQuestionAction(view)) return;
      setStatus('questionsShelfStatus', editing ? 'Answer updated. Layne will re-evaluate it in the background.' :
        'Answer saved for background learning. No conversation or action was started.', 'ready');
      await loadQuestions(tab);
    } catch (error) {
      if (!await maySettleOwnerQuestionAction(view)) return;
      setStatus('questionsShelfStatus', error.message, 'error'); submit.disabled = false;
    }
  });
  return form;
}
function renderPendingQuestion(item) {
  const actionView = ownerQuestionActionView();
  const card = node('article', null, 'question-card');
  const questionKind = item.category === 'technical' ? 'Technical learning' :
    item.category === 'vocal' ? 'Vocal learning' : 'General curiosity';
  card.append(node('p', `${questionKind}${item.topic ? ` · ${item.topic}` : ''}`, 'question-meta'));
  card.append(node('h3', item.question));
  if (item.why_asking) card.append(node('p', `Why Layne is asking: ${item.why_asking}`, 'question-why'));
  if (item.excerpt) {
    const details = document.createElement('details');
    const summary = node('summary', 'Relevant interaction context');
    details.append(summary, node('blockquote', `“${item.excerpt}”`));
    card.append(details);
  }
  if (item.category === 'technical' &&
      ((Array.isArray(item.technical_evidence) && item.technical_evidence.length) ||
       (Array.isArray(item.capability_evidence) && item.capability_evidence.length))) {
    const details = document.createElement('details');
    details.append(node('summary', 'Operational evidence Layne used'));
    for (const evidence of (item.technical_evidence || []).slice(0, 8)) {
      const parts = [];
      if (evidence.occurred_at) parts.push(time(evidence.occurred_at));
      if (evidence.room) parts.push(evidence.room);
      if (evidence.capabilities?.length) parts.push(evidence.capabilities.join(', '));
      if (evidence.action) parts.push(evidence.action.replaceAll('_', ' '));
      if (evidence.target) parts.push(evidence.target);
      if (evidence.stage_latency_ms && Object.keys(evidence.stage_latency_ms).length) {
        parts.push(Object.entries(evidence.stage_latency_ms).map(([key, ms]) => `${key.replaceAll('_', ' ')} ${Math.round(ms)} ms`).join(', '));
      }
      if (evidence.outcome?.verified !== undefined && evidence.outcome?.verified !== null) {
        parts.push(evidence.outcome.verified ? 'provider verified' : 'not provider verified');
      }
      details.append(node('p', parts.join(' · ') || evidence.kind || 'Operational record', 'question-history-meta'));
    }
    for (const capability of (item.capability_evidence || []).slice(0, 5)) {
      details.append(node('p', `${capability.name || 'Registered capability'}${capability.description ? ` · ${capability.description}` : ''}`, 'question-history-meta'));
    }
    card.append(details);
  }
  card.append(node('p', `Added ${time(item.created_at)}` +
    (item.source_interaction_ids?.length > 1 ? ` · supported by ${item.source_interaction_ids.length} interactions` : ''),
    'question-meta'));
  card.append(questionForm(item));
  const actions = node('div', null, 'question-card-actions');
  const dismiss = node('button', 'Dismiss', 'secondary'); dismiss.type = 'button';
  dismiss.addEventListener('click', async () => {
    if (!isCurrentQuestionView(actionView)) return;
    dismiss.disabled = true;
    try {
      await request(`/questions/${encodeURIComponent(item.id)}/dismiss`, {method: 'POST'}, actionView);
      if (!await maySettleOwnerQuestionAction(actionView)) return;
      setStatus('questionsShelfStatus', 'Question dismissed. Layne will respect the cooldown.', 'ready');
      await loadQuestions(tab);
    } catch (error) {
      if (!await maySettleOwnerQuestionAction(actionView)) return;
      setStatus('questionsShelfStatus', error.message, 'error'); dismiss.disabled = false;
    }
  });
  actions.append(dismiss); card.append(actions); return card;
}
function questionHistoryLearningStatus(item) {
  if (item?.status === 'dismissed') return 'Dismissed';
  if (item?.status === 'answer_deleted') return 'Answer removed';
  if (item?.status !== 'answered') return 'Learning status unavailable';
  switch (item.learning_status) {
    case 'learned': return 'Answer analyzed; attributed knowledge was recorded';
    case 'candidate': return 'Answer analyzed; uncertain items remain candidates';
    case 'uncertain': return 'Answer saved; no verified learning result';
    case 'failed': return 'Answer saved; learning analysis did not finish';
    case 'pending': return 'Answer saved; learning analysis pending';
    default: return 'Answer saved; learning status unavailable';
  }
}
function renderQuestionHistory(item) {
  const actionView = ownerQuestionActionView();
  const card = node('article', null, 'question-history-item');
  card.append(node('h4', item.question));
  if (item.excerpt) card.append(node('blockquote', `“${item.excerpt}”`));
  const statusLabel = questionHistoryLearningStatus(item);
  card.append(node('p', `${statusLabel} · updated ${time(item.updated_at)}`, 'question-history-meta'));
  if (item.answer) {
    card.append(node('p', item.answer, 'question-history-answer'));
    const learned = [...(item.learning?.knowledge || []), ...(item.learning?.observations || [])];
    if (learned.length) {
      const details = document.createElement('details');
      details.append(node('summary', 'What Layne recorded'));
      for (const value of learned) {
        const summary = value.statement || `${value.expression || item.expression} → ${value.meaning || 'uncertain'}`;
        details.append(node('p', `${summary}${value.attribution ? ` · ${value.attribution.replaceAll('_', ' ')}` : ''}${value.lifecycle_status ? ` · ${value.lifecycle_status}` : ''}`, 'question-history-meta'));
      }
      card.append(details);
    }
    const investigation = item.learning?.environmental_investigation;
    if (item.category === 'technical' && investigation && typeof investigation === 'object') {
      const details = document.createElement('details');
      details.append(node('summary', 'Environmental investigation and uncertainty'));
      if (investigation.window?.from || investigation.window?.to) {
        details.append(node('p', `Evidence window: ${time(investigation.window.from)} – ${time(investigation.window.to)} · ${investigation.window.basis === 'cited_event_timestamps' ? 'anchored to cited events' : 'no reliable event-time anchor'}`, 'question-history-meta'));
      }
      const boundary = investigation.counterfactual_boundary;
      if (boundary) {
        details.append(node('p', `Counterfactual boundary: ${boundary.timestamp ? time(boundary.timestamp) : 'unknown'} · ${boundary.decision_time_evidence_refs?.length || 0} receipt-verified decision-time observations · later events are context only`, 'question-history-meta'));
      }
      const statuses = investigation.source_status && typeof investigation.source_status === 'object' ?
        Object.entries(investigation.source_status) : [];
      if (statuses.length) details.append(node('p', `Source availability: ${statuses.map(([source, state]) => `${source.replaceAll('_', ' ')} ${String(state).replaceAll('_', ' ')}`).join(' · ')}`, 'question-history-meta'));
      for (const observation of (Array.isArray(investigation.observations) ? investigation.observations : []).slice(0, 48)) {
        const parts = [];
        if (observation.occurred_at) parts.push(time(observation.occurred_at));
        if (observation.location) parts.push(observation.location.replaceAll('_', ' '));
        if (observation.event_type) parts.push(observation.event_type.replaceAll('_', ' '));
        if (observation.reported_state) parts.push(`sensor reported ${String(observation.reported_state).replaceAll('_', ' ')}`);
        if (observation.routine_id) parts.push(`routine ${observation.routine_id.replaceAll('_', ' ')}`);
        if (observation.time_uncertainty_ms) parts.push(`±${Math.round(Number(observation.time_uncertainty_ms) / 1000)} s`);
        if (observation.counterfactual_role) parts.push(String(observation.counterfactual_role).replaceAll('_', ' '));
        details.append(node('p', parts.join(' · ') || observation.evidence_ref || 'Environmental observation', 'question-history-meta'));
      }
      for (const estimate of (Array.isArray(investigation.shadow_room_estimates) ? investigation.shadow_room_estimates : []).slice(0, 8)) {
        details.append(node('p', `Shadow estimate · ${String(estimate.room || 'room').replaceAll('_', ' ')}: sensor ${String(estimate.sensor_reported_state || 'unknown').replaceAll('_', ' ')}; ${String(estimate.occupancy_hypothesis || 'uncertain').replaceAll('_', ' ')} · owner identity unknown · uncalibrated`, 'question-history-meta'));
      }
      for (const warning of (Array.isArray(investigation.sensor_interpretation_limits) ? investigation.sensor_interpretation_limits : []).slice(0, 6)) {
        details.append(node('p', warning, 'question-history-meta'));
      }
      for (const candidate of (Array.isArray(investigation.recurring_sequence_candidates) ? investigation.recurring_sequence_candidates : []).slice(0, 5)) {
        const sequence = Array.isArray(candidate.sequence) ? candidate.sequence.join(' → ') : 'event sequence';
        details.append(node('p', `Unvalidated sequence candidate: ${sequence.replaceAll('_', ' ')} · ${candidate.distinct_days || 0} distinct days · correlation only`, 'question-history-meta'));
      }
      const labels = Array.isArray(item.learning?.environmental_labels) ? item.learning.environmental_labels : [];
      for (const label of labels.slice(0, 8)) {
        details.append(node('p', `Learning candidate: ${label.claim || 'environmental observation'} · ${String(label.status || label.evidence_basis || 'uncertain').replaceAll('_', ' ')}${label.time_expression ? ` · ${label.time_expression}` : ''}${label.evidence_refs?.length ? ` · linked to ${label.evidence_refs.length} event${label.evidence_refs.length === 1 ? '' : 's'}` : ' · no event link'}`, 'question-history-meta'));
      }
      card.append(details);
    }
    const actions = node('div', null, 'question-card-actions');
    const edit = node('button', 'Edit answer', 'secondary'); edit.type = 'button';
    edit.addEventListener('click', () => { if (!card.querySelector('.question-edit-form')) card.append(questionForm(item, {editing: true})); });
    const remove = node('button', 'Delete answer', 'secondary'); remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!isCurrentQuestionView(actionView)) return;
      remove.disabled = true;
      try {
        await request(`/questions/${encodeURIComponent(item.id)}/answer`, {method: 'DELETE'}, actionView);
        if (!await maySettleOwnerQuestionAction(actionView)) return;
        setStatus('questionsShelfStatus', 'Answer removed and its dependent learning evidence withdrawn.', 'ready');
        await loadQuestions(tab);
      } catch (error) {
        if (!await maySettleOwnerQuestionAction(actionView)) return;
        setStatus('questionsShelfStatus', error.message, 'error'); remove.disabled = false;
      }
    });
    actions.append(edit, remove); card.append(actions);
  }
  return card;
}
async function loadQuestions(category = tab) {
  if (!active || !authorized || category === 'confirmations' || questionsLoading) return;
  questionsLoading = true;
  const generation = ++questionGeneration;
  const view = {epoch: questionAuthEpoch, generation, category};
  setStatus('questionsShelfStatus', 'Loading questions…', 'loading');
  const query = `status=pending&category=${encodeURIComponent(category)}&limit=50`;
  const historyQuery = `status=history&category=${encodeURIComponent(category)}&limit=100`;
  const [pendingResult, historyResult, confirmationsResult] = await Promise.allSettled([
    request(`/questions?${query}`), request(`/questions?${historyQuery}`), request('/confirmations'),
  ]);
  questionsLoading = false;
  if (generation !== questionGeneration || !active || !authorized || tab !== category) {
    if (active && authorized && tab === category) void loadQuestions(category);
    return;
  }
  if (!await maySettleOwnerQuestionAction(view)) return;
  if (pendingResult.status === 'rejected' || historyResult.status === 'rejected') {
    const error = pendingResult.status === 'rejected' ? pendingResult.reason : historyResult.reason;
    setStatus('questionsShelfStatus', error?.message || 'Layne’s question service is unavailable.', 'error');
    return;
  }
  const pending = pendingResult.value;
  const history = historyResult.value;
  const pendingItems = Array.isArray(pending.items) ? pending.items : [];
  const historyItems = Array.isArray(history.items) ? history.items : [];
  $('questionsPendingList').replaceChildren(...pendingItems.map(renderPendingQuestion));
  $('questionsEmpty').hidden = pendingItems.length > 0;
  $('questionsHistoryList').replaceChildren(...historyItems.map(renderQuestionHistory));
  const metrics = $('technicalQuestionsMetrics');
  if (category === 'technical' && pending.technical_metrics) {
    const value = pending.technical_metrics;
    metrics.textContent = `${value.questions_generated || 0} generated · ${value.answered || 0} answered · ${value.dismissed || 0} dismissed · ${value.event_labels_acquired || 0} event labels · ${value.preferences_learned || 0} preferences · ${value.recurring_failure_questions || 0} recurring issues · ${value.improvement_candidates_generated || 0} improvement candidates. No automation changes are applied; performance changes require measurement.`;
    metrics.hidden = false;
  } else if (metrics) metrics.hidden = true;
  if (pending.pending_counts) updateCounts(pending.pending_counts);
  else updateCounts({[category]: pending.pending_count ?? pending.items?.length ?? 0});
  if (confirmationsResult.status === 'fulfilled') {
    const result = confirmationsResult.value;
    updateCounts({confirmations: result.total ?? result.items?.length ?? 0});
  }
  setStatus('questionsShelfStatus', pendingItems.length ?
    `${pendingItems.length} unanswered question${pendingItems.length === 1 ? '' : 's'}. Answer whenever convenient.` :
    'No unanswered questions.', 'ready');
}
async function loadConfirmations() {
  if (!active || !authorized || confirmationsLoading) return;
  confirmationsLoading = true;
  const generation = ++confirmationGeneration;
  setStatus('confirmationsShelfStatus', 'Loading existing Layne approvals…', 'loading');
  const [approvalResult, questionResult] = await Promise.allSettled([
    request('/confirmations'), request('/questions?status=pending&limit=1'),
  ]);
  confirmationsLoading = false;
  if (generation !== confirmationGeneration || !active || !authorized || tab !== 'confirmations') {
    if (active && authorized && tab === 'confirmations') void loadConfirmations();
    return;
  }
  if (questionResult.status === 'fulfilled') updateCounts(questionResult.value.pending_counts || {});
  if (approvalResult.status === 'rejected') {
    setStatus('confirmationsShelfStatus', approvalResult.reason?.message || 'The existing approval service is unavailable.', 'error');
    return;
  }
  const result = approvalResult.value;
  const items = Array.isArray(result.items) ? result.items : [];
  const host = $('confirmationsList');
  host.replaceChildren(...items.map(item => {
    const card = node('article', null, 'confirmation-shelf-card');
    card.dataset.confirmationEntry = item.confirmation_id;
    card.append(node('h3', item.preview || 'Action awaiting confirmation'));
    card.append(node('p', `${item.tool || 'Layne capability'} · ${item.risk_level || 'risk not stated'} risk · expires in ${Math.max(0, Number(item.expires_in_seconds) || 0)} seconds`, 'confirmation-meta'));
    const actions = node('div', null, 'confirmation-card-actions');
    for (const [approve, label] of [[false, 'Cancel'], [true, 'Approve']]) {
      const button = node('button', label, approve ? 'primary' : 'secondary'); button.type = 'button';
      button.addEventListener('click', async () => {
        button.disabled = true;
        for (const sibling of actions.querySelectorAll('button')) sibling.disabled = true;
        try {
          if (typeof window.smartHomeFetch !== 'function') throw new Error('Layne’s existing approval service is unavailable.');
          const outcome = await window.smartHomeFetch(`/confirmations/${encodeURIComponent(item.confirmation_id)}`, {
            method: 'POST', timeoutMs: 30000, headers: {'Content-Type': 'application/json'}, body: JSON.stringify({approve}),
          });
          window.dispatchEvent(new CustomEvent('layne-confirmation-settled', {detail: {confirmationId: item.confirmation_id, approve}}));
          const verified = outcome?.verified === true || outcome?.result?.verified === true;
          setStatus('confirmationsShelfStatus', approve ?
            (verified ? 'Approval completed and verified.' : 'Approval processed; review the returned activity for its result.') :
            'Confirmation cancelled.', 'ready');
          await loadConfirmations();
        } catch (error) {
          setStatus('confirmationsShelfStatus', error.message, 'error');
          button.disabled = false;
          for (const sibling of actions.querySelectorAll('button')) sibling.disabled = false;
        }
      });
      actions.append(button);
    }
    card.append(actions); return card;
  }));
  $('confirmationsEmpty').hidden = items.length > 0;
  updateCounts({confirmations: items.length});
  setStatus('confirmationsShelfStatus', items.length ?
    `${items.length} existing one-use approval${items.length === 1 ? '' : 's'} awaiting a decision.` :
    'No pending confirmations.', 'ready');
}
function load() { if (tab === 'confirmations') return loadConfirmations(); return loadQuestions(tab); }
function setAuthorized(value) {
  if (!value || authorized !== !!value) { questionAuthEpoch++; questionGeneration++; confirmationGeneration++; }
  authorized = !!value;
  if (!authorized) {
    $('questionsPendingList')?.replaceChildren(); $('questionsHistoryList')?.replaceChildren();
    $('confirmationsList')?.replaceChildren(); $('questionsEmpty').hidden = true; $('confirmationsEmpty').hidden = true;
    updateCounts({general: 0, technical: 0, vocal: 0, confirmations: 0});
    setStatus('questionsShelfStatus', 'Sign in with the owner account to load Layne’s private questions.', 'offline');
    setStatus('confirmationsShelfStatus', 'Sign in with the owner account to load existing approvals.', 'offline');
  } else if (active) load();
}
function start() {
  active = true; load();
  if (!refreshTimer) refreshTimer = setInterval(() => { if (!document.hidden) load(); }, 30000);
}
function stop() {
  active = false; questionGeneration++; confirmationGeneration++;
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
}

document.querySelectorAll('[data-question-tab]').forEach(button => button.addEventListener('click', () => setTab(button.dataset.questionTab)));
window.addEventListener('roggy-page', event => { if (event.detail?.page === 'questions') start(); else stop(); });
window.addEventListener('roggy-auth', event => setAuthorized(!!event.detail?.signedIn));
window.addEventListener('layne-question-tab', event => {
  if (event.detail?.tab) setTab(event.detail.tab);
  if (event.detail?.confirmationId) {
    setTimeout(() => document.querySelector(`[data-confirmation-entry="${CSS.escape(event.detail.confirmationId)}"]`)
      ?.scrollIntoView({block: 'center', behavior: 'smooth'}), 120);
  }
});
document.addEventListener('visibilitychange', () => { if (active && !document.hidden) load(); });
if (!$('questionsPage')?.hidden) start();
const initialQuestionAuthEpoch = questionAuthEpoch;
if (window.roggyGetSession) window.roggyGetSession()
  .then(result => { if (initialQuestionAuthEpoch === questionAuthEpoch)
    setAuthorized(result?.data?.session?.user?.id === window.ROGGY_OWNER_USER_ID); })
  .catch(() => { if (initialQuestionAuthEpoch === questionAuthEpoch) setAuthorized(false); });
