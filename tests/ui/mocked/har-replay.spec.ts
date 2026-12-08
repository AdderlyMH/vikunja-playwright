import { rmSync } from 'node:fs';
import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import {
  ProjectTasksPage,
  harFile,
  recordApiHar,
  replayApiHar,
  VIEW_TASKS,
} from '../../../src/ui/index.ts';

// The HAR holds bearer JWTs, the refresh cookie and a Set-Cookie with a new refresh token: it is
// written to .cache/har/ (gitignored, not uploaded) and deleted in the finally block.
test.describe('HAR replay', { tag: ['@ui', '@mocked'] }, () => {
  test('List view replays the recorded tasks, not the live backend', async ({
    ownerApi,
    extraContext,
  }) => {
    // 1. [API seed] With ownerApi, create a project with three tasks.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const renamedTitle = `Plan the offsite ${uniqueName('t')}`;
    const otherTitles = [`Book the train ${uniqueName('t')}`, `Pick a hotel ${uniqueName('t')}`];
    const titles = [renamedTitle, ...otherTitles];
    const renamedTask = (
      await ownerApi.tasks.create(project.id, buildTask({ title: renamedTitle }))
    ).data();
    for (const title of otherTitles) {
      (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    }
    const har = harFile(`list-view-${uniqueName('har')}`);

    try {
      // 2. [UI] Record: open the List view in its own context with every API v2 response recorded,
      //    then close the context, which writes the HAR.
      const recording = await extraContext();
      const recordingPage = await recording.newPage();
      await recordApiHar(recordingPage, har);
      const recorded = new ProjectTasksPage(recordingPage);
      await recorded.goto(project.id);
      for (const title of titles) await expect(recorded.task(title)).toBeVisible();
      await recording.close();

      // 3. [API seed] Change the backend after the recording: rename a task and add one.
      const changedTitle = `Changed after recording ${uniqueName('t')}`;
      const addedTitle = `Added after recording ${uniqueName('t')}`;
      (await ownerApi.tasks.patch(renamedTask.id, { title: changedTitle })).data();
      (await ownerApi.tasks.create(project.id, buildTask({ title: addedTitle }))).data();

      // 4. [UI] Replay in a new context (API from the HAR, anything else aborted, websocket stubbed):
      //    the List view shows the recorded tasks, not the changed backend.
      const replaying = await extraContext();
      const replayPage = await replaying.newPage();
      const replay = await replayApiHar(replayPage, har);
      const replayed = new ProjectTasksPage(replayPage);
      await replayed.goto(project.id);
      for (const title of titles) await expect(replayed.task(title)).toBeVisible();
      await expect(replayed.doneCheckboxes).toHaveCount(titles.length);
      await expect(replayed.task(changedTitle)).toBeHidden();
      await expect(replayed.task(addedTitle)).toBeHidden();
      expect(replay.aborted().filter(({ path }) => VIEW_TASKS.test(path))).toEqual([]);
    } finally {
      rmSync(har, { force: true });
    }
  });
});
