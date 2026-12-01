(() => {
  const $ = id => document.getElementById(id);
  let activeRow = null;
  const text = value => value == null ? '' : String(value);
  const label = value => ({
    person_visible: 'Person visible', no_person_visible: 'No person visible',
    partially_visible: 'Partially visible', unsure: 'Unsure', correct: 'Correct',
    mostly_correct: 'Mostly correct', incorrect: 'Incorrect',
    activity_captured: 'Activity captured', missed_person_or_activity: 'Missed person or activity',
    too_early: 'Too early', too_late: 'Too late', poor_frame: 'Poor frame',
    person_present: 'Person present', no_person_present: 'No person present',
    uncertain: 'Uncertain', unknown: 'Unknown',
  })[value] || 'Unknown';
  function node(tag, className, value) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (value != null) item.textContent = value;
    return item;
  }
  function radioGroup(name, values, selected, className, icons) {
    const group = node('div', className);
    for (let index = 0; index < values.length; index++) {
      const choice = node('label', 'camera-feedback-choice');
      const input = document.createElement('input');
      input.type = 'radio'; input.name = name; input.value = values[index][0];
      input.checked = input.value === selected;
      const icon = node('span', '', icons[index]);
      icon.setAttribute('aria-hidden', 'true');
      choice.append(input, icon, node('b', '', values[index][1]));
      group.append(choice);
    }
    return group;
  }
  function textField(name, title, placeholder, value, rows) {
    const wrapper = node('label', 'camera-feedback-text-label');
    wrapper.append(node('span', '', title));
    const input = document.createElement('textarea');
    input.name = name; input.maxLength = 1200; input.rows = rows || 2;
    input.placeholder = placeholder; input.value = value || '';
    wrapper.append(input);
    return wrapper;
  }
  function selectField(name, title, options, selected) {
    const wrapper = node('label', 'camera-feedback-select-label');
    wrapper.append(node('span', '', title));
    const select = document.createElement('select'); select.name = name;
    for (const [value, caption] of options) {
      const option = document.createElement('option'); option.value = value; option.textContent = caption;
      select.append(option);
    }
    select.value = selected || options[0][0]; wrapper.append(select);
    return { wrapper, select };
  }
  function fieldset(title, hint) {
    const set = document.createElement('fieldset');
    const legend = document.createElement('legend'); legend.append(document.createTextNode(title));
    if (hint) legend.append(node('small', '', hint));
    set.append(legend); return set;
  }
  function setStatus(message, error) {
    const status = $('cameraFeedbackStatus');
    if (status) { status.textContent = message; status.dataset.state = error ? 'error' : 'success'; }
  }
  function checked(form, name) { return form.querySelector('[name="' + name + '"]:checked')?.value || ''; }

  function renderPanel(row) {
    const panel = $('cameraFeedbackPanel');
    if (!panel) return;
    activeRow = row;
    panel.replaceChildren();
    const image = row.camera_image;
    if (!image || !image.image_id || !image.activity_event_id) {
      panel.append(node('span', 'eyebrow', 'IMAGE REVIEW'), node('h3', '', 'Feedback is syncing'),
        node('p', '', 'This photograph is visible, but its private image record is not ready yet. Feedback will be available after the capture sync completes.'));
      return;
    }
    const feedback = row.camera_feedback || {};
    const eventFeedback = row.camera_event_feedback || {};
    const heading = node('div', 'camera-feedback-heading');
    const headingCopy = node('div');
    headingCopy.append(node('span', 'eyebrow', 'IMAGE REVIEW'), node('h3', '', 'Teach Layne about this photograph'));
    heading.append(headingCopy, node('span', 'camera-feedback-state',
      row.camera_interpretation ? 'Candidate lesson saved' : feedback.id ? 'Feedback saved · interpretation pending' : 'Not reviewed'));
    panel.append(heading, node('p', 'camera-feedback-separation',
      'Image visibility, event presence, capture quality, and description accuracy are saved separately. An empty photograph does not mean the event had no person.'));
    const form = document.createElement('form'); form.id = 'cameraFeedbackForm'; form.className = 'camera-feedback-form';

    const visibility = fieldset('Person visibility in this image');
    visibility.append(radioGroup('person_visibility', [
      ['person_visible', 'Visible'], ['no_person_visible', 'None visible'],
      ['partially_visible', 'Partly visible'], ['unsure', 'Unsure'],
    ], feedback.person_visibility, 'camera-feedback-choices camera-feedback-visibility', ['●', '○', '◐', '?']));
    form.append(visibility);

    const accuracy = fieldset('Was Layne’s description accurate?');
    accuracy.append(radioGroup('description_accuracy', [
      ['correct', 'Correct'], ['mostly_correct', 'Mostly'], ['incorrect', 'Incorrect'],
    ], feedback.description_accuracy, 'camera-feedback-choices camera-feedback-accuracy', ['✓', '−', '×']));
    const descriptionComment = textField('description_comment', 'What should Layne correct?',
      'For example: that is a shadow, not a person.', feedback.description_comment, 3);
    descriptionComment.hidden = !['mostly_correct', 'incorrect'].includes(feedback.description_accuracy);
    descriptionComment.id = 'cameraDescriptionCommentWrap';
    accuracy.append(descriptionComment); form.append(accuracy);

    const capture = fieldset('How effective was this capture?');
    capture.append(selectField('capture_effectiveness', 'Capture result', [
      ['', 'Choose if known'], ['activity_captured', 'The relevant activity was captured'],
      ['missed_person_or_activity', 'The camera missed the person or activity'],
      ['too_early', 'The photograph was too early'], ['too_late', 'The photograph was too late'],
      ['poor_frame', 'The selected frame was poor'], ['unknown', 'Unknown'],
    ], feedback.capture_effectiveness).wrapper);
    capture.append(textField('capture_comment', 'Capture notes', 'Optional timing or frame-selection details', feedback.capture_comment, 2));
    form.append(capture);

    const eventSet = fieldset('Separate event review', '(optional)');
    eventSet.className = 'camera-event-feedback';
    eventSet.append(node('p', '', 'Use this only for what you know happened during the camera event. It does not change the image label.'));
    const eventGrid = node('div', 'camera-feedback-event-grid');
    const presence = selectField('event_person_presence', 'Was a person present during the event?', [
      ['unknown', 'Unknown'], ['person_present', 'Person present'], ['no_person_present', 'No person present'],
    ], eventFeedback.person_presence);
    const detector = selectField('detector_correctness', 'Was the event detector correct?', [
      ['unknown', 'Unknown'], ['correct', 'Correct'], ['incorrect', 'Incorrect'], ['uncertain', 'Uncertain'],
    ], eventFeedback.detector_correctness);
    eventGrid.append(presence.wrapper, detector.wrapper);
    eventSet.append(eventGrid, textField('event_comment', 'Event notes', 'Optional evidence about the wider event', eventFeedback.event_comment, 2));
    form.append(eventSet);
    form.dataset.initialEvent = JSON.stringify([presence.select.value, detector.select.value,
      eventFeedback.event_comment || '']);

    const actions = node('div', 'camera-feedback-actions');
    const save = node('button', 'primary', 'Save feedback'); save.type = 'submit';
    const remove = node('button', 'secondary', 'Remove image review'); remove.type = 'button';
    remove.hidden = !feedback.id;
    actions.append(save, remove); form.append(actions);
    const status = node('p', 'status', row.camera_interpretation ? 'Candidate lesson saved' :
      feedback.id ? 'Feedback saved · interpretation pending' : 'Not reviewed');
    status.id = 'cameraFeedbackStatus'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    form.append(status); panel.append(form);
    const interpretation = node('div', 'camera-feedback-interpretation');
    interpretation.id = 'cameraFeedbackInterpretation';
    renderInterpretation(interpretation, row);
    panel.append(interpretation);

    form.querySelectorAll('[name="description_accuracy"]').forEach(input => input.addEventListener('change', () => {
      descriptionComment.hidden = !['mostly_correct', 'incorrect'].includes(input.value);
    }));
    form.addEventListener('submit', event => {
      event.preventDefault(); saveFeedback(row, form, false).catch(error => setStatus(error.message || 'Feedback could not be saved.', true));
    });
    remove.addEventListener('click', () => {
      if (confirm('Remove this image review? Separate event feedback will stay as recorded.')) {
        saveFeedback(row, form, true).catch(error => setStatus(error.message || 'Feedback could not be removed.', true));
      }
    });
    const retry = interpretation.querySelector('[data-camera-feedback-interpret]');
    if (retry) retry.addEventListener('click', () => interpretFeedback(row).catch(error => setStatus(error.message || 'Layne could not interpret this feedback yet.', true)));
  }

  function renderInterpretation(root, row) {
    const feedback = row.camera_feedback || {};
    const eventFeedback = row.camera_event_feedback || {};
    const interpretation = row.camera_interpretation;
    if (!interpretation && !feedback.id) return;
    if (!interpretation) {
      const pending = node('div', 'camera-feedback-pending');
      pending.append(node('b', '', 'Natural-language interpretation is pending.'),
        node('p', '', 'Feedback is saved. Local vision interpretation can be retried when Layne is available.'));
      const retry = node('button', 'secondary', 'Ask Layne to interpret'); retry.type = 'button'; retry.dataset.cameraFeedbackInterpret = '';
      pending.append(retry); root.append(pending); return;
    }
    const result = interpretation.result || {};
    const event = eventFeedback.person_presence || 'unknown';
    const statement = feedback.person_visibility === 'no_person_visible' && event === 'unknown'
      ? 'Your feedback established that no person was visible in this selected photograph. Person presence during the event remains unknown.'
      : feedback.capture_effectiveness === 'missed_person_or_activity' && event === 'person_present'
        ? 'Your feedback established that the event had a person, but the selected photograph missed them. This is a capture or frame-selection example, not a negative image label.'
        : 'Image feedback: ' + label(feedback.person_visibility) + '. Event presence: ' + label(event) + '.';
    const details = document.createElement('details'); details.className = 'camera-feedback-learned';
    details.append(node('summary', '', 'What Layne learned'), node('p', '', statement));
    details.append(node('p', '', 'Candidate lesson: ' + (result.generalizable_lesson || result.candidate_adaptation || 'No general rule is supported yet.')));
    if (event === 'unknown' && ['person_present', 'no_person_present'].includes(result.event_presence_candidate)) {
      details.append(node('small', '', 'Layne found possible event context in the written feedback (' +
        label(result.event_presence_candidate) + '). The event fact remains unknown until you confirm it in Separate event review.'));
    }
    if (Array.isArray(result.failure_categories) && result.failure_categories.length) {
      details.append(node('small', '', 'Review areas: ' + result.failure_categories.map(label).join(', ')));
    }
    details.append(node('small', '', 'Model interpretation is a candidate and does not count as a validated improvement.'));
    root.append(details);
  }

  async function saveFeedback(row, form, remove) {
    if (typeof sb === 'undefined' || !smartHomeControlAllowed) throw new Error('Sign in as the camera owner to save feedback.');
    setStatus(remove ? 'Removing review…' : 'Saving feedback…', false);
    const fields = new FormData(form);
    const eventValues = [fields.get('event_person_presence') || 'unknown',
      fields.get('detector_correctness') || 'unknown', fields.get('event_comment')?.trim() || ''];
    const updateEvent = JSON.stringify(eventValues) !== form.dataset.initialEvent;
    const personVisibility = remove ? null : checked(form, 'person_visibility') || null;
    const descriptionAccuracy = remove ? null : checked(form, 'description_accuracy') || null;
    const captureEffectiveness = remove ? null : fields.get('capture_effectiveness') || null;
    const descriptionComment = remove ? null : fields.get('description_comment')?.trim() || null;
    const captureComment = remove ? null : fields.get('capture_comment')?.trim() || null;
    if (!remove && !personVisibility && !descriptionAccuracy && !captureEffectiveness &&
        !descriptionComment && !captureComment && !updateEvent) {
      throw new Error('Choose at least one image or event review label before saving.');
    }
    const image = row.camera_image;
    const blob = await cameraBinary('/camera/front-door/image/' + encodeURIComponent(row.snapshot_name));
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const imageHash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
    if (image.content_sha256 && image.content_sha256 !== imageHash) throw new Error('The saved photo no longer matches its registered image hash.');
    const feedback = {
      image_id: image.image_id, activity_event_id: image.activity_event_id, image_sha256: imageHash,
      request_id: crypto.randomUUID(), event_request_id: crypto.randomUUID(), update_event_feedback: updateEvent,
      person_visibility: personVisibility, description_accuracy: descriptionAccuracy,
      description_comment: descriptionComment, capture_effectiveness: captureEffectiveness,
      capture_comment: captureComment, event_person_presence: eventValues[0],
      detector_correctness: eventValues[1], event_comment: eventValues[2] || null, is_deleted: remove,
    };
    const response = await sb.functions.invoke('push-notifications', { body: { action: 'camera_feedback', feedback } });
    if (response.error || !response.data?.ok) throw new Error(response.error?.message || response.data?.error?.message || 'Feedback could not be saved.');
    if (remove) {
      row.camera_feedback = null; row.camera_interpretation = null; row.camera_learning_examples = [];
      renderPanel(row); setStatus('Image review removed. Separate event feedback is unchanged.', false);
      if (typeof loadFrontDoorEvents === 'function') loadFrontDoorEvents({ runCleanup: false }).catch(() => {});
      return;
    }
    row.camera_feedback = {
      ...(row.camera_feedback || {}), id: response.data.feedback_revision?.id,
      image_id: image.image_id, activity_event_id: image.activity_event_id,
      person_visibility: personVisibility, description_accuracy: descriptionAccuracy,
      description_comment: descriptionComment, capture_effectiveness: captureEffectiveness,
      capture_comment: captureComment, interpretation_status: 'pending',
    };
    if (updateEvent) row.camera_event_feedback = {
      ...(row.camera_event_feedback || {}), person_presence: eventValues[0],
      detector_correctness: eventValues[1], event_comment: eventValues[2] || null,
    };
    renderPanel(row); setStatus('Feedback saved. Layne is interpreting the exact retained image…', false);
    await interpretFeedback(row, feedback);
  }

  async function interpretFeedback(row, submitted) {
    const feedback = row.camera_feedback, image = row.camera_image;
    if (!feedback?.id || !image?.image_id) throw new Error('Save image feedback before asking Layne to interpret it.');
    const review = submitted || {
      image_id: image.image_id, activity_event_id: image.activity_event_id,
      feedback_revision_id: feedback.id, person_visibility: feedback.person_visibility || null,
      description_accuracy: feedback.description_accuracy || null, description_comment: feedback.description_comment || null,
      capture_effectiveness: feedback.capture_effectiveness || null, capture_comment: feedback.capture_comment || null,
      event_person_presence: row.camera_event_feedback?.person_presence || 'unknown',
      detector_correctness: row.camera_event_feedback?.detector_correctness || 'unknown',
      event_comment: row.camera_event_feedback?.event_comment || null,
    };
    const blob = await cameraBinary('/camera/front-door/image/' + encodeURIComponent(row.snapshot_name));
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const imageHash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
    if (image.content_sha256 && image.content_sha256 !== imageHash) throw new Error('The saved photo no longer matches its registered image hash.');
    const result = await cameraJson('/camera/front-door/feedback/interpret', {
      method: 'POST', timeoutMs: 180000, body: JSON.stringify({
        snapshot_name: row.snapshot_name, image_sha256: imageHash, image_id: image.image_id,
        activity_event_id: image.activity_event_id, feedback_revision_id: feedback.id,
        person_visibility: review.person_visibility, description_accuracy: review.description_accuracy,
        description_comment: review.description_comment, capture_effectiveness: review.capture_effectiveness,
        capture_comment: review.capture_comment, event_person_presence: review.event_person_presence || 'unknown',
        detector_correctness: review.detector_correctness || 'unknown', event_comment: review.event_comment,
        original_analysis: row.analysis || {},
      }),
    });
    const interpretation = {
      feedback_revision_id: feedback.id, image_id: image.image_id, activity_event_id: image.activity_event_id,
      model_name: result.model_name || 'camera_vision', model_version: result.model_version || 'unknown',
      result, status: 'candidate',
    };
    const response = await sb.functions.invoke('push-notifications', {
      body: { action: 'camera_feedback_interpretation', interpretation },
    });
    if (response.error || !response.data?.ok) throw new Error(response.error?.message || 'Layne’s interpretation could not be saved.');
    if (response.data.stale) throw new Error('This review changed while Layne was interpreting it. Reopen the photograph to retry.');
    row.camera_interpretation = { result, status: 'candidate', model_name: interpretation.model_name, model_version: interpretation.model_version };
    row.camera_feedback.interpretation_status = 'candidate';
    renderPanel(row); setStatus('Feedback and candidate lesson saved. No adaptation has been validated or deployed.', false);
    if (typeof loadFrontDoorEvents === 'function') loadFrontDoorEvents({ runCleanup: false }).catch(() => {});
  }

  function renderSummary(rows) {
    const root = $('frontDoorLearningSummary');
    if (!root) return;
    root.replaceChildren();
    const images = (rows || []).filter(row => row.camera_image);
    const reviewed = images.filter(row => row.camera_feedback && [
      row.camera_feedback.person_visibility, row.camera_feedback.description_accuracy,
      row.camera_feedback.capture_effectiveness,
    ].some(Boolean));
    const count = predicate => reviewed.filter(predicate).length;
    const stats = [
      ['Images reviewed', reviewed.length],
      ['Images with people', count(row => row.camera_feedback.person_visibility === 'person_visible')],
      ['Images with no person', count(row => row.camera_feedback.person_visibility === 'no_person_visible')],
      ['Partial or unsure', count(row => ['partially_visible', 'unsure'].includes(row.camera_feedback.person_visibility))],
      ['Description accuracy', count(row => row.camera_feedback.description_accuracy === 'correct') + ' correct · ' +
        count(row => row.camera_feedback.description_accuracy === 'mostly_correct') + ' mostly · ' +
        count(row => row.camera_feedback.description_accuracy === 'incorrect') + ' incorrect'],
      ['Capture feedback', count(row => row.camera_feedback.capture_effectiveness === 'missed_person_or_activity') +
        ' misses · ' + count(row => ['too_early', 'too_late'].includes(row.camera_feedback.capture_effectiveness)) + ' timing issues'],
      ['Separate event labels', images.filter(row => ['person_present', 'no_person_present'].includes(row.camera_event_feedback?.person_presence)).length],
    ];
    const allExamples = images.flatMap(row => row.camera_learning_examples || []);
    stats.push(['Learning candidates', allExamples.filter(item => item.lifecycle_status === 'candidate').length]);
    stats.push(['Validated / deployed', allExamples.filter(item => item.lifecycle_status === 'validated').length +
      ' / ' + allExamples.filter(item => item.lifecycle_status === 'deployed').length]);
    const header = node('div', 'front-door-learning-head');
    const title = node('div');
    title.append(node('span', 'eyebrow', 'CAMERA LEARNING'), node('h3', '', 'Review and learning status'));
    header.append(title, node('span', 'camera-feedback-state', reviewed.length + ' reviewed'));
    const grid = node('div', 'front-door-learning-grid');
    for (const [titleText, value] of stats) {
      const card = node('div'); card.append(node('span', '', titleText), node('b', '', String(value))); grid.append(card);
    }
    const details = document.createElement('details'); details.className = 'front-door-what-learned';
    details.append(node('summary', '', 'What Layne learned'),
      node('p', '', 'Image labels and event labels are counted separately. Candidate lessons are not validated model improvements.'));
    const lessons = reviewed.filter(row => row.camera_interpretation);
    if (lessons.length) {
      const list = document.createElement('ul');
      for (const row of lessons) {
        const feedback = row.camera_feedback, event = row.camera_event_feedback?.person_presence || 'unknown';
        const result = row.camera_interpretation.result || {};
        const lesson = feedback.person_visibility === 'no_person_visible' && event === 'unknown'
          ? 'No person was visible in this selected photograph; event presence remains unknown.'
          : feedback.capture_effectiveness === 'missed_person_or_activity' && event === 'person_present'
            ? 'The event had a person, but this photograph missed them; review capture timing or frame selection.'
            : result.generalizable_lesson || result.candidate_adaptation || 'Feedback has been recorded for evaluation.';
        const item = node('li');
        item.append(node('b', '', row.short_description || 'Front door image'), node('span', '', lesson),
          node('small', '', 'Candidate lesson · ' + (typeof smartTime === 'function' ? smartTime(row.captured_at) : '')));
        if (event === 'unknown' && ['person_present', 'no_person_present'].includes(result.event_presence_candidate)) {
          item.append(node('small', '', 'Possible event context (' + label(result.event_presence_candidate) + ') is unconfirmed.'));
        }
        list.append(item);
      }
      details.append(list);
    } else {
      details.append(node('p', '', 'No candidate lessons yet. Review a photograph to start building labeled evidence.'));
    }
    root.append(header, grid, details);
  }

  window.CameraFeedback = { open: renderPanel, renderSummary, clear: () => {
    activeRow = null;
    const panel = $('cameraFeedbackPanel');
    if (panel) panel.replaceChildren();
  } };
})();
