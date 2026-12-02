import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const [html, script, styles, staticManifest] = await Promise.all([
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('voice-history.js', root), 'utf8'),
  readFile(new URL('voice-history.css', root), 'utf8'),
  readFile(new URL('scripts/static-files.mjs', root), 'utf8'),
]);

test('AI command history ships the private review, feedback, and learning controls', () => {
  assert.match(html, /id="voiceHistoryPanel"/);
  assert.match(html, /Command History/);
  assert.match(html, /voiceLearningStats/);
  assert.match(html, /voiceLearningHistory/);
  assert.match(html, /voice-history\.js/);
  assert.match(html, /voice-history\.css/);
  assert.match(staticManifest, /'voice-history\.js', 'voice-history\.css'/);
  assert.match(styles, /\.voice-command-card/);

  assert.match(script, /ROGGY_OWNER_USER_ID/);
  assert.match(script, /rating:'correct'/);
  assert.match(script, /makeFeedbackEditor\(item,'partial'/);
  assert.match(script, /makeFeedbackEditor\(item,'incorrect'/);
  assert.match(script, /retain_audio_for_training/);
  assert.match(script, /Words actually spoken/);
  assert.match(script, /body\.recording_review=\{audio_id:clip\.value,spoken_words:words\.value\.trim\(\),speaker:speaker\.value\}/);
  assert.match(script, /\['Unsure','unknown'\]/);
  assert.match(script, /feedback_history/);
  assert.match(script, /renderFeedbackAnalysis/);
  assert.match(script, /analysis-correction/);
  assert.match(script, /it does not listen to the recording itself/);
  assert.match(script, /Correct Layne’s understanding/);
  assert.match(script, /What Layne learned/);
  assert.match(script, /Earliest likely divergence/);
  assert.match(script, /Counterfactual plan \(descriptive only\)/);
  assert.match(script, /Validated for conditional use/);
  assert.match(script, /Conflicting evidence/);
  assert.match(script, /Applies when:/);
  assert.match(script, /Exceptions:/);
  assert.match(script, /cannot execute actions/);
  assert.match(styles, /\.voice-feedback-analysis/);
  assert.match(styles, /\.voice-learning-lesson/);
  assert.match(script, /learning-history/);
  assert.match(script, /'Disable':'Re-enable after validation'/);
  assert.match(script, /Re-enable after validation/);
  assert.match(script, /row\.status==='applied'\?'disable':'enable'/);
  assert.match(script, /method:'DELETE'/);
  assert.doesNotMatch(script, /fetch\([^\n]*(?:\/chat|\/execute|\/dispatch)/i,
    'feedback UI must not submit corrected commands for execution');
});
