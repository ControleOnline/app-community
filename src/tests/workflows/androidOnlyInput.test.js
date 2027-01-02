// Manual production deploy restricted to one Android app (app-community#2442).
const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const workflow = yaml.parse(fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8'));

describe('deploy.yml android_only', () => {
  test('is optional and empty by default, so scheduled deploys build every app', () => {
    const input = workflow.on.workflow_dispatch.inputs.android_only;
    expect(input.required).toBe(false);
    expect(input.default).toBe('');
  });

  test.each(['android', 'android-custom'])('every %s step is skipped for the other apps', job => {
    for (const step of workflow.jobs[job].steps) {
      expect(step.if).toContain('!inputs.android_only || inputs.android_only == ');
      expect(step.if).toContain('matrix.display_name');
    }
  });

  test('client apps are selected by "<client> <name>", never by the bare name', () => {
    for (const step of workflow.jobs.android.steps) {
      expect(step.if).toContain("matrix.client && format('{0} {1}', matrix.client, matrix.display_name)");
    }
  });

  test('On Act is uploaded to the internal track as a draft', () => {
    const act = workflow.jobs.android.strategy.matrix.include.find(app => app.display_name === 'Act');
    expect(act.track).toBe('internal');
    expect(act.fixed_track).toBe('internal');
    const build = workflow.jobs.android.steps.find(step => step.uses === './.github/actions/android-build');
    expect(build.with.play_track).toBe('${{ matrix.fixed_track || vars.ANDROID_PLAY_TRACK || matrix.track }}');
    expect(act.release_status).toBe('draft');
    expect(act.publish_play).toBeUndefined();
  });
});
