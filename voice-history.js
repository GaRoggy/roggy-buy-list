const $ = id => document.getElementById(id);
const FILTERS = [
  ['all','All commands'],['unreviewed','Unreviewed'],['correct','Correct'],
  ['partial','Partially correct'],['incorrect','Incorrect'],['recognition','Recognition errors'],
  ['interpretation','Interpretation errors'],['execution','Execution errors'],
];
let active = false, authorized = false, loading = false, filter = 'all', refreshTimer = null;
const audioUrls = new Set();
const bridge = () => String(window.ROGGY_AI_CONFIG?.bridgeUrl || '').replace(/\/$/, '');
function status(text, state = 'ready') { const node=$('voiceHistoryStatus'); if(node){node.textContent=text;node.dataset.state=state;} }
async function request(path, options = {}) {
  const sessionResult = await window.roggyGetSession?.();
  const session = sessionResult?.data?.session;
  if (!session?.access_token || session.user?.id !== window.ROGGY_OWNER_USER_ID) throw new Error('Sign in with the owner account to review command history.');
  const response = await fetch(`${bridge()}/voice-interactions${path}`, {
    ...options, headers: { Authorization:`Bearer ${session.access_token}`, ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers||{}) },
    cache:'no-store', redirect:'error',
  });
  if (!response.ok) {
    let message='The private voice history service could not complete the request.';
    try { const payload=await response.json(); message=String(payload?.error?.message||payload?.detail||message).slice(0,240); } catch {}
    throw new Error(message);
  }
  return response.status===204 ? null : response;
}
function text(tag, value, className) { const node=document.createElement(tag); if(className)node.className=className; node.textContent=value==null?'':String(value); return node; }
function pretty(value) { try { return JSON.stringify(value,null,2); } catch { return String(value); } }
function displayTime(value) {
  const date=new Date(value||'');
  return Number.isNaN(date.getTime())?'Time unavailable':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date);
}
function outcomeLabel(item) {
  const outcome=item?.outcome||{}, status=String(outcome.status||'unknown').toLowerCase();
  if(outcome.verified===true)return 'Verified';
  if(status.includes('partial'))return 'Partially completed';
  if(status.includes('clarification'))return 'Clarification requested';
  if(status==='failed'||status==='error'||outcome.success===false)return 'Failed';
  if(outcome.success===true)return 'Completed · verification unavailable';
  return 'Outcome unverified';
}
function makeFeedbackEditor(item, rating, existing) {
  const form=document.createElement('form'); form.className='voice-feedback-editor';
  const refs=Array.isArray(item.audio_refs)?item.audio_refs:[];
  const label=text('label',rating==='partial'?'What was slightly off?':'What did you actually mean?');
  const input=document.createElement('textarea'); input.rows=2; input.maxLength=rating==='partial'?1200:2000; input.required=true;
  input.placeholder=rating==='partial'?'Describe the part that needs correcting…':'Write the intended request in natural language…';
  if(existing)input.value=rating==='partial'?(existing.comment||''):(existing.correction||'');
  label.append(input);
  const keepWrap=document.createElement('label'); keepWrap.className='voice-audio-training-optin';
  const keep=document.createElement('input'); keep.type='checkbox'; keep.checked=false;
  keepWrap.append(keep,document.createTextNode(' Retain linked audio locally for the configured training-retention period'));
  if(rating!=='correct')form.append(label);
  let clip, words, speaker;
  if(refs.length){
    const review=document.createElement('details');
    review.append(text('summary','Verify the words in a recording'));
    const clipLabel=text('label','Recording');
    clip=document.createElement('select');
    clip.add(new Option('Choose the recording you listened to',''));
    for(const ref of refs)clip.add(new Option(ref.room||ref.microphone_id||'Microphone',ref.audio_id));
    clipLabel.append(clip);
    const wordsLabel=text('label','Words actually spoken');
    words=document.createElement('textarea');
    words.rows=2; words.maxLength=2000;
    words.placeholder='Include the wake word if it is audible in this clip.';
    wordsLabel.append(words);
    const speakerLabel=text('label','Who spoke?');
    speaker=document.createElement('select');
    for(const [name,value] of [['Unsure','unknown'],['Me','owner'],['Someone else','other']]){
      speaker.add(new Option(name,value));
    }
    speakerLabel.append(speaker);
    const prior=item.feedback?.labels?.recording_review;
    if(prior&&refs.some(ref=>ref.audio_id===prior.audio_id)){
      clip.value=prior.audio_id; words.value=prior.spoken_words; speaker.value=prior.speaker;
      keep.checked=true; review.open=true;
    }
    review.append(clipLabel,wordsLabel,speakerLabel);
    form.append(review);
  }
  const actions=document.createElement('div'); actions.className='voice-feedback-form-actions';
  const save=text('button','Save feedback','primary'); save.type='submit';
  const cancel=text('button','Cancel','secondary'); cancel.type='button'; cancel.addEventListener('click',()=>form.remove());
  actions.append(cancel,save); form.append(keepWrap,actions);
  form.addEventListener('submit',async event=>{
    event.preventDefault(); save.disabled=true;
    const body={request_id:crypto.randomUUID(),rating,retain_audio_for_training:keep.checked};
    if(rating==='partial')body.comment=input.value.trim();
    if(rating==='incorrect')body.correction=input.value.trim();
    if(clip&&(clip.value||words.value.trim()||speaker.value!=='unknown')){
      if(!clip.value||!words.value.trim()||!keep.checked){
        status('Choose the reviewed recording, enter its spoken words, and allow local audio retention.','error');
        save.disabled=false;
        return;
      }
      body.recording_review={audio_id:clip.value,spoken_words:words.value.trim(),speaker:speaker.value};
    }
    try {
      const response=await request(`/${encodeURIComponent(item.interaction_id)}/feedback`,{method:'POST',body:JSON.stringify(body)});
      await response.json(); status('Feedback saved. It is available to Layne’s local learning process.','ready'); await load();
    } catch(error) { status(error.message,'error'); save.disabled=false; }
  });
  return form;
}
async function playAudio(item, ref, button) {
  button.disabled=true; button.textContent='Loading audio…';
  try {
    const response=await request(`/${encodeURIComponent(item.interaction_id)}/audio/${ref.audio_id}`,{headers:{Accept:'audio/wav'}});
    const blob=await response.blob(); const url=URL.createObjectURL(blob); audioUrls.add(url);
    const audio=document.createElement('audio'); audio.controls=true; audio.preload='none'; audio.src=url;
    button.replaceWith(audio); audio.addEventListener('ended',()=>{URL.revokeObjectURL(url);audioUrls.delete(url);},{once:true});
  } catch(error) { button.textContent='Audio unavailable'; button.title=error.message; button.disabled=true; }
}
function detailList(title, values) {
  if(!Array.isArray(values)||!values.length)return null;
  const section=document.createElement('section'); section.className='voice-detail-block'; section.append(text('h4',title));
  for(const value of values) {
    const row=document.createElement('div'); row.className='voice-detail-row';
    if(value&&typeof value==='object')row.textContent=pretty(value); else row.textContent=String(value);
    section.append(row);
  }
  return section;
}
function renderFeedbackAnalysis(item) {
  const feedback=item.feedback, state=item.feedback_analysis;
  if(!feedback||!state)return null;
  const panel=document.createElement('section');panel.className='voice-feedback-analysis';
  panel.append(text('h4','Layne’s understanding of your feedback'));
  const record=state.record&&typeof state.record==='object'?state.record:null;
  if(state.status==='pending'||state.status==='processing') {
    panel.append(text('p','Layne is reviewing the interaction and your comment in the background. No action is executed by this analysis.','voice-feedback-analysis-status'));
  } else if(state.status==='failed') {
    panel.append(text('p','Feedback analysis is unavailable right now. Your original feedback is still saved.','voice-feedback-analysis-status'));
  } else if(record) {
    panel.append(text('p',record.user_explanation||'Analysis complete. Review the interpretation below.','voice-feedback-analysis-explanation'));
    if(record.original_intent)panel.append(text('p',`Likely intent (${String(record.original_intent_basis||'inference').replaceAll('_',' ')}): ${record.original_intent}`,'voice-feedback-analysis-fact'));
    if(record.layne_believed)panel.append(text('p',`Layne believed: ${record.layne_believed}`,'voice-feedback-analysis-fact'));
    if(record.what_layne_did)panel.append(text('p',`Recorded outcome: ${record.what_layne_did}`,'voice-feedback-analysis-fact'));
    if(Array.isArray(record.correct_portions)&&record.correct_portions.length)panel.append(text('p',`Got right: ${record.correct_portions.slice(0,4).join('; ')}`,'voice-feedback-analysis-fact'));
    if(Array.isArray(record.incorrect_portions)&&record.incorrect_portions.length)panel.append(text('p',`Needs correction: ${record.incorrect_portions.slice(0,4).join('; ')}`,'voice-feedback-analysis-fact'));
    for(const cause of Array.isArray(record.likely_causes)?record.likely_causes.slice(0,4):[]) {
      if(cause&&cause.explanation)panel.append(text('p',`Possible cause (${cause.certainty||'unknown'}): ${cause.explanation}`,'voice-feedback-analysis-cause'));
    }
    const counterfactual=record.counterfactual;
    if(counterfactual&&counterfactual.earliest_divergence) {
      panel.append(text('p',`Earliest likely divergence (${counterfactual.basis||'unknown'}): ${String(counterfactual.earliest_divergence).replaceAll('_',' ')}`,'voice-feedback-analysis-fact'));
      if(counterfactual.expected_user_outcome)panel.append(text('p',`Expected outcome: ${counterfactual.expected_user_outcome}`,'voice-feedback-analysis-fact'));
      if(Array.isArray(counterfactual.expected_plan)&&counterfactual.expected_plan.length)panel.append(detailList('Counterfactual plan (descriptive only)',counterfactual.expected_plan));
    }
    const lessons=Array.isArray(record.learning_lessons)?record.learning_lessons.slice(0,6):[];
    if(lessons.length) {
      const section=document.createElement('section');section.className='voice-learning-lessons';
      section.append(text('h4','What Layne learned'));
      const labels={candidate:'Candidate only',validated:'Validated for conditional use',contested:'Conflicting evidence',reverted:'Paused after conflicting evidence',superseded:'Replaced by a newer correction',diagnostic:'Evidence recorded'};
      for(const lesson of lessons) {
        const item=document.createElement('article');item.className='voice-learning-lesson';
        item.append(text('p',`${labels[lesson.lifecycle_status]||'Candidate only'} · ${String(lesson.lesson_type||'lesson').replaceAll('_',' ')}`,'voice-learning-lesson-status'));
        item.append(text('p',lesson.statement||lesson.proposed_behavior||'A learning candidate was recorded.','voice-learning-lesson-text'));
        if(lesson.conditions?.length)item.append(text('p',`Applies when: ${lesson.conditions.join('; ')}`,'voice-learning-lesson-scope'));
        if(lesson.exceptions?.length)item.append(text('p',`Exceptions: ${lesson.exceptions.join('; ')}`,'voice-learning-lesson-scope'));
        if(lesson.lesson_type==='preference'&&lesson.preference_strength&&lesson.preference_strength!=='unspecified')item.append(text('p',`Preference strength: ${lesson.preference_strength}`,'voice-learning-lesson-scope'));
        if(lesson.support_count>1)item.append(text('p',`Evidence: ${lesson.support_count} interactions across ${lesson.distinct_sessions||0} sessions.`,'voice-learning-lesson-evidence'));
        if(lesson.validation_needed)item.append(text('p',`Next validation: ${lesson.validation_needed}`,'voice-learning-lesson-evidence'));
        item.append(text('p','This record is advisory. It cannot execute actions, change permissions, or change wake authorization.','voice-learning-lesson-safety'));
        section.append(item);
      }
      panel.append(section);
    } else {
      const proposal=record.learning_proposal;
      if(proposal&&proposal.type!=='none') {
        panel.append(text('p',`Learning candidate (${String(proposal.scope||'unclear').replaceAll('_',' ')}; evidence ${String(proposal.evidence_sufficiency||'insufficient').replaceAll('_',' ')}): ${proposal.summary||'No details provided.'}${proposal.validation_needed?` Validation: ${proposal.validation_needed}`:''}`,'voice-feedback-analysis-proposal'));
      } else panel.append(text('p','No reusable change is proposed from this interaction.','voice-feedback-analysis-proposal'));
    }
    if(state.model)panel.append(text('p',`Analyzed locally with ${state.model}${state.elapsed_ms!=null?` in ${Math.round(state.elapsed_ms)} ms`:''}.`,'voice-feedback-analysis-meta'));
  }
  panel.append(text('p','The text model uses transcripts and acoustic metadata; it does not listen to the recording itself.','voice-feedback-analysis-meta'));
  const form=document.createElement('form');form.className='voice-feedback-analysis-correction';
  const label=text('label','If Layne misunderstood your feedback, correct it in your own words.');
  const input=document.createElement('textarea');input.rows=2;input.maxLength=2000;input.required=true;
  input.placeholder='For example: I was correcting the reminder lookup, not asking Layne to create a reminder.';
  if(state.owner_correction)input.value=state.owner_correction;
  label.append(input);
  const actions=document.createElement('div');actions.className='voice-feedback-form-actions';
  const save=text('button','Correct Layne’s understanding','secondary');save.type='submit';
  actions.append(save);form.append(label,actions);
  form.addEventListener('submit',async event=>{
    event.preventDefault();save.disabled=true;
    try {
      await request(`/${encodeURIComponent(item.interaction_id)}/analysis-correction`,{
        method:'POST',body:JSON.stringify({correction:input.value.trim()}),
      });
      status('Correction saved. Layne will reanalyze the feedback without executing an action.','ready');await load();
    } catch(error) {status(error.message,'error');save.disabled=false;}
  });
  panel.append(form);return panel;
}
function renderItem(item) {
  const card=document.createElement('article'); card.className='voice-command-card';
  const head=document.createElement('div'); head.className='voice-command-head';
  const title=document.createElement('div'); title.append(text('time',displayTime(item.occurred_at),'voice-command-time'));
  const mic=`${item.primary_microphone_id||'Unknown microphone'}${item.primary_room?` · ${item.primary_room}`:''}`;
  title.append(text('div',mic,'voice-command-mic'));
  const feedback=item.feedback;
  const badge=text('span',feedback?.rating?({correct:'Marked correct',partial:'Needs a small correction',incorrect:'Correction provided'}[feedback.rating]||'Reviewed'):'Not reviewed',`voice-feedback-badge ${feedback?.rating||'unreviewed'}`);
  head.append(title,badge); card.append(head);
  const raw=String(item.raw_transcript||item.canonical_transcript||'').trim();
  card.append(text('div',raw||'No accepted transcript was produced.','voice-command-transcript'));
  const understood=String(item.contextual_reconstruction||item.normalized_command||'').trim();
  if(understood&&understood.toLocaleLowerCase()!==raw.toLocaleLowerCase()) {
    const meaning=document.createElement('p'); meaning.className='voice-command-meaning'; meaning.append(text('b','Layne understood: '),document.createTextNode(understood)); card.append(meaning);
  }
  const outcome=item.outcome||{}; card.append(text('p',`${outcomeLabel(item)}${outcome.summary?` · ${outcome.summary}`:''}`,'voice-command-outcome'));
  const feedbackAnalysis=renderFeedbackAnalysis(item);if(feedbackAnalysis)card.append(feedbackAnalysis);
  const refs=Array.isArray(item.audio_refs)?item.audio_refs:[];
  if(refs.length){const audioRow=document.createElement('div');audioRow.className='voice-audio-row';for(const ref of refs){const play=text('button',`▶ Play · ${ref.room||ref.microphone_id||'microphone'}`,'secondary');play.type='button';play.addEventListener('click',()=>playAudio(item,ref,play));audioRow.append(play);}card.append(audioRow);}
  const buttons=document.createElement('div'); buttons.className='voice-feedback-controls';
  const current=feedback?.rating;
  const positive=text('button',`✓ ${current==='correct'?'Correct':'I understood this'}`,'voice-rating correct'); positive.type='button';
  const partial=text('button',`− ${current==='partial'?'Edit partial feedback':'Something was slightly off'}`,'voice-rating partial'); partial.type='button';
  const incorrect=text('button',`✕ ${current==='incorrect'?'Edit correction':'Layne misunderstood'}`,'voice-rating incorrect'); incorrect.type='button';
  positive.addEventListener('click',async()=>{
    if(refs.length){
      card.querySelector('.voice-feedback-editor')?.remove();
      card.append(makeFeedbackEditor(item,'correct',current==='correct'?feedback:null));
      return;
    }
    positive.disabled=true;
    try{
      const r=await request(`/${encodeURIComponent(item.interaction_id)}/feedback`,{method:'POST',body:JSON.stringify({request_id:crypto.randomUUID(),rating:'correct'})});
      await r.json();status('Positive feedback saved.','ready');await load();
    }catch(error){status(error.message,'error');positive.disabled=false;}
  });
  partial.addEventListener('click',()=>{card.querySelector('.voice-feedback-editor')?.remove();card.append(makeFeedbackEditor(item,'partial',current==='partial'?feedback:null));});
  incorrect.addEventListener('click',()=>{card.querySelector('.voice-feedback-editor')?.remove();card.append(makeFeedbackEditor(item,'incorrect',current==='incorrect'?feedback:null));});
  buttons.append(positive,partial,incorrect); card.append(buttons);
  const details=document.createElement('details'); details.className='voice-command-details'; details.append(text('summary','Recognition and action details'));
  const micros=detailList('Microphone observations',item.microphones);
  const alternatives=detailList('Recognition alternatives',item.alternatives);
  const caps=detailList('Selected capabilities',item.selected_capabilities);
  const intent=detailList('Selected intent',Array.isArray(item.selected_intent)?item.selected_intent:[item.selected_intent].filter(Boolean));
  const parameters=detailList('Extracted parameters',Array.isArray(item.parameters)?item.parameters:[item.parameters].filter(Boolean));
  const prepared=detailList('Prepared action plan',[item.prepared_action].filter(Boolean));
  const result=item.result||{}; const tools=detailList('Action parameters and provider results',result.tool_results);
  const wake=detailList('Wake evidence',[item.wake_evidence].filter(x=>x&&Object.keys(x).length));
  const timing=detailList('Processing latency',[item.stage_latency_ms].filter(x=>x&&Object.keys(x).length));
  for(const part of [micros,alternatives,caps,intent,parameters,prepared,tools,wake,timing])if(part)details.append(part);
  if(Array.isArray(item.feedback_history)&&item.feedback_history.length){
    const history=detailList('Feedback revisions',item.feedback_history.map(row=>({revision:row.revision,rating:row.rating,comment:row.comment,correction:row.correction,current:row.current,at:row.created_at})));if(history)details.append(history);
  }
  if(refs.length){const deleteAudio=document.createElement('div');deleteAudio.className='voice-delete-audio';for(const ref of refs){const button=text('button',`Delete audio · ${ref.room||ref.microphone_id}`,'text-action');button.type='button';button.addEventListener('click',async()=>{if(!confirm('Delete this local recording? The interaction and feedback will remain.'))return;try{await request(`/${encodeURIComponent(item.interaction_id)}/audio/${ref.audio_id}`,{method:'DELETE'});status('Recording deleted.','ready');await load();}catch(error){status(error.message,'error');}});deleteAudio.append(button);}details.append(deleteAudio);}
  const deleteInteraction=text('button','Delete interaction and learning evidence','text-action');deleteInteraction.type='button';deleteInteraction.addEventListener('click',async()=>{if(!confirm('Delete this interaction, audio, feedback, and its dependent learning evidence?'))return;try{await request(`/${encodeURIComponent(item.interaction_id)}`,{method:'DELETE'});status('Interaction and linked learning evidence deleted.','ready');await load();}catch(error){status(error.message,'error');}});details.append(deleteInteraction);
  card.append(details); return card;
}
function renderStats(summary) {
  const host=$('voiceLearningStats');if(!host)return;
  const accuracy=summary.reviewed_command_accuracy==null?'Not established':`${Math.round(summary.reviewed_command_accuracy*100)}% (${summary.reviewed_command_accuracy_denominator} reviewed)`;
  const values=[['Total commands',summary.total_commands],['Unreviewed',summary.unreviewed_commands],['Correct',summary.correct_commands],['Partially correct',summary.partially_correct_commands],['Incorrect',summary.incorrect_commands],['Reviewed accuracy',accuracy],['Learning examples',summary.training_examples_collected],['Active adaptations',summary.learning_adaptations_applied],['Pending candidates',summary.pending_learning_candidates],['Automatic accuracy','Not established']];
  host.replaceChildren(...values.map(([label,value])=>{const cell=document.createElement('div');cell.className='voice-stat';cell.append(text('b',value??0),text('span',label));return cell;}));
}
function renderLearning(history) {
  const host=$('voiceLearningHistory');if(!host)return;
  const rows=[...(Array.isArray(history?.applied)?history.applied:[]),
    ...(Array.isArray(history?.disabled)?history.disabled:[]),
    ...(Array.isArray(history?.contested)?history.contested:[])];
  host.replaceChildren();
  if(!rows.length){host.append(text('p','No validated adaptations have been activated yet.','quiet-state'));return;}
  for(const row of rows){
    const li=document.createElement('li');
    const statusLabel=row.status==='applied'?'Active interpretation adaptation':row.status==='disabled'?'Disabled adaptation':'Contested; no hint is used';
    li.append(text('b',statusLabel),document.createTextNode(` “${row.trigger}” → “${row.meaning}” · ${row.evidence_count} corrections across ${row.distinct_sessions} sessions`));
    if(row.status==='applied'||row.status==='disabled'){
      const button=text('button',row.status==='applied'?'Disable':'Re-enable after validation','text-action');button.type='button';
      button.addEventListener('click',async()=>{button.disabled=true;try{const action=row.status==='applied'?'disable':'enable';await request('/learning-history/control',{method:'POST',body:JSON.stringify({trigger_text:row.trigger,intended_text:row.meaning,action})});status(action==='disable'?'Learned hint disabled.':'Re-enabled for worker revalidation.','ready');await load();}catch(error){status(error.message,'error');button.disabled=false;}});
      li.append(button);
    }
    host.append(li);
  }
}
function renderLinguisticMemory(items) {
  const host=$('voiceLinguisticMemory');if(!host)return;
  host.replaceChildren();
  if(!Array.isArray(items)||!items.length){host.append(text('p','No personalized language meanings or candidates yet.','quiet-state'));return;}
  for(const row of items){
    const li=text('li','');li.className='voice-linguistic-entry';
    const state=String(row.lifecycle_status||'candidate').replaceAll('_',' ');
    li.append(text('b',`${row.observed_form||row.subject||'Expression'} → ${row.intended_form||'meaning uncertain'}`));
    li.append(text('p',`${state} · ${row.source_kind==='owner_explicit_definition'?'owner-defined':'inferred candidate'} · confidence ${Math.round(Number(row.confidence||0)*100)}%`,'voice-linguistic-state'));
    if(row.conditions?.length)li.append(text('p',`Applies when: ${row.conditions.join('; ')}`));
    if(row.exceptions?.length)li.append(text('p',`Exceptions: ${row.exceptions.join('; ')}`));
    if(row.examples?.length)li.append(text('p',`Example: ${row.examples[0]}`));
    if(row.support_count>1)li.append(text('p',`Evidence: ${row.support_count} observations across ${row.distinct_sessions||0} sessions; this is not owner confirmation unless marked owner-defined.`,'voice-linguistic-evidence'));
    const actions=document.createElement('div');actions.className='voice-linguistic-actions';
    if(row.lifecycle_status!=='disabled'&&row.lifecycle_status!=='superseded'){
      const disable=text('button','Disable meaning','text-action');disable.type='button';
      disable.addEventListener('click',async()=>{disable.disabled=true;try{await request(`/linguistic-memory/${encodeURIComponent(row.id)}/control`,{method:'POST',body:JSON.stringify({action:'disable'})});status('Personalized meaning disabled.','ready');await load();}catch(error){status(error.message,'error');disable.disabled=false;}});actions.append(disable);
      const revise=text('button','Correct in my own words','text-action');revise.type='button';
      revise.addEventListener('click',()=>{if(li.querySelector('form'))return;const form=document.createElement('form');form.className='voice-linguistic-correction';const input=document.createElement('textarea');input.rows=2;input.maxLength=1200;input.required=true;input.placeholder='Explain the meaning, context, or exception in natural language…';const submit=text('button','Submit correction','primary');submit.type='submit';const cancel=text('button','Cancel','secondary');cancel.type='button';cancel.addEventListener('click',()=>form.remove());form.append(input,cancel,submit);form.addEventListener('submit',async event=>{event.preventDefault();submit.disabled=true;try{await request(`/linguistic-memory/${encodeURIComponent(row.id)}/correction`,{method:'POST',body:JSON.stringify({correction:input.value.trim()})});status('Language correction queued for local analysis. No action will be executed.','ready');form.remove();await load();}catch(error){status(error.message,'error');submit.disabled=false;}});li.append(form);input.focus();});actions.append(revise);
    }
    const remove=text('button','Forget meaning','text-action');remove.type='button';remove.addEventListener('click',async()=>{if(!confirm('Forget this meaning and its supporting language evidence?'))return;remove.disabled=true;try{await request(`/linguistic-memory/${encodeURIComponent(row.id)}/control`,{method:'POST',body:JSON.stringify({action:'delete'})});status('Personalized meaning and supporting evidence removed.','ready');await load();}catch(error){status(error.message,'error');remove.disabled=false;}});actions.append(remove);
    li.append(actions);host.append(li);
  }
}
async function load() {
  if(!active||!authorized||loading)return;
  loading=true;status('Loading private command history…','loading');
  try {
    const [summaryResponse,listResponse,learningResponse,languageResponse]=await Promise.all([
      request('/summary'),request(`?filter=${encodeURIComponent(filter)}&limit=50&offset=0`),request('/learning-history'),request('/linguistic-memory?include_inactive=true'),
    ]);
    const [summary,page,learning,language]=await Promise.all([summaryResponse.json(),listResponse.json(),learningResponse.json(),languageResponse.json()]);
    renderStats(summary);renderLearning(learning);renderLinguisticMemory(language.lessons);
    const list=$('voiceCommandList'),items=Array.isArray(page.items)?page.items:[];
    list.replaceChildren(...items.map(renderItem));
    $('voiceCommandEmpty').hidden=items.length>0;
    $('voiceCommandEmpty').textContent=filter==='all'?'No retained addressed voice commands yet.':'No commands match this filter.';
    status(`${page.total??items.length} retained interactions · newest first`,'ready');
  } catch(error) {status(error.message,'error');}
  finally {loading=false;}
}
function clearAudio() { for(const url of audioUrls)URL.revokeObjectURL(url);audioUrls.clear(); }
function setAuthorized(value) { authorized=!!value;if(!authorized){clearAudio();$('voiceCommandList')?.replaceChildren();$('voiceLearningStats')?.replaceChildren();$('voiceLearningHistory')?.replaceChildren();$('voiceLinguisticMemory')?.replaceChildren();status('Sign in with the owner account to review private command history.','offline');} else if(active)load(); }
function start() { active=true;load();if(!refreshTimer)refreshTimer=setInterval(()=>{if(!document.hidden)load();},30000); }
function stop() { active=false;if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null;}clearAudio(); }
document.getElementById('voiceCommandFilter')?.addEventListener('change',event=>{filter=event.target.value;load();});
window.addEventListener('roggy-page',event=>{if(event.detail?.page==='ai')start();else stop();});
window.addEventListener('roggy-auth',event=>setAuthorized(!!event.detail?.signedIn));
window.addEventListener('roggy-smart-home-event',event=>{if(event.detail?.type==='layne_voice_response'&&active){clearTimeout(window.__layneVoiceHistoryRefresh);window.__layneVoiceHistoryRefresh=setTimeout(load,700);}});
window.addEventListener('pagehide',clearAudio);
if(!document.getElementById('aiPage')?.hidden)start();
if(window.roggyGetSession)window.roggyGetSession().then(result=>setAuthorized(result?.data?.session?.user?.id===window.ROGGY_OWNER_USER_ID)).catch(()=>setAuthorized(false));
