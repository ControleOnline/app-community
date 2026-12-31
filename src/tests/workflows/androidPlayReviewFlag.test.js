const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const workflow = yaml.parse(fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8'));
const action = yaml.parse(fs.readFileSync(path.join(root, '.github/actions/android-build/action.yml'), 'utf8'));

const matrix = workflow.jobs.android.strategy.matrix.include;
const build = workflow.jobs.android.steps.find(step => step.uses === './.github/actions/android-build');
const upload = action.runs.steps.find(step => String(step.uses || '').startsWith('r0adkll/upload-google-play'));

describe('Play upload: changesNotSentForReview (#1491)', () => {
  test('only the Service app sets the flag in the deploy matrix', () => {
    const flagged = matrix.filter(app => app.play_changes_not_sent_for_review === 'true').map(app => app.display_name);
    expect(flagged).toEqual(['Service']);
  });

  test('deploy.yml passes the matrix value, defaulting to false', () => {
    expect(build.with.play_changes_not_sent_for_review)
      .toBe("${{ matrix.play_changes_not_sent_for_review || 'false' }}");
  });

  test('the action reads its input and the derived env.APP_TYPE, never the empty inputs.app_type', () => {
    expect(action.inputs.play_changes_not_sent_for_review.default).toBe('auto');
    const expression = upload.with.changesNotSentForReview;
    expect(expression).toContain("inputs.play_changes_not_sent_for_review == 'true'");
    expect(expression).toContain("env.APP_TYPE == 'SERVICE'");
    expect(expression).not.toContain('inputs.app_type');
  });

  test('a refused commit retries once with the opposite flag (#1986)', () => {
    const uploads = action.runs.steps.filter(step => String(step.uses || '').startsWith('r0adkll/upload-google-play'));
    expect(uploads).toHaveLength(2);
    const [first, retry] = uploads;
    expect(first.id).toBe('play_upload');
    expect(first['continue-on-error']).toBe(true);
    expect(retry.if).toContain("steps.play_upload.outcome == 'failure'");
    expect(retry.id).toBe('play_retry');
    expect(retry['continue-on-error']).toBe(true);
    const inner = first.with.changesNotSentForReview.replace(/^\$\{\{\s*|\s*\}\}$/g, '');
    expect(retry.with.changesNotSentForReview).toBe(`\${{ !(${inner}) }}`);
    expect({...retry.with, changesNotSentForReview: null}).toEqual({...first.with, changesNotSentForReview: null});
  });

  test('when both fail, a fallback commits without the parameter and fails the job itself (#2258)', () => {
    const fallback = action.runs.steps.find(step => String(step.run || '').includes('play-upload-fallback.cjs'));
    expect(fallback.if).toContain("steps.play_retry.outcome == 'failure'");
    expect(fallback['continue-on-error']).toBeUndefined();
    expect(fallback.env.PLAY_STATUS).toBe('${{ inputs.play_status }}');
  });
});
