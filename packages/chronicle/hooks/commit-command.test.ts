import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { QLabPlugin } from "../../../opencode/plugin.ts";
import { COMMIT_COMMAND, commitDirs } from "./commit-command.ts";

// No import can join the three copies, so compare source text: sample commands would miss the edit nobody thought to test.
// The shell reads the command line by line, which is what the m flag does here.
test("check-branch.sh gates on the same commit command", async () => {
  const sh = await readFile(join(import.meta.dir, "check-branch.sh"), "utf-8");
  const pattern = sh.match(/^commit_re='([^']+)'$/m)?.[1];
  expect(
    pattern?.replaceAll("[[:space:]]", "\\s").replaceAll("[:space:]", "\\s"),
  ).toBe(COMMIT_COMMAND.source);
  expect(COMMIT_COMMAND.flags).toBe("m");
});

test("opencode/plugin.ts gates on the same commit command", () => {
  expect(QLabPlugin.COMMIT_COMMAND.source).toBe(COMMIT_COMMAND.source);
  expect(QLabPlugin.COMMIT_COMMAND.flags).toBe(COMMIT_COMMAND.flags);
});

test.each([
  ["git commit -m x", [[]]],
  ["cd /wt && git add . && git commit -m x", [["-C", "/wt"]]],
  ["cd '/w t'; git commit", [["-C", "/w t"]]],
  ['cd "/w t"\ngit commit', [["-C", "/w t"]]],
  ["git -C /wt commit -m x", [["-C", "/wt"]]],
  ["git -c a=b -C '/wt' commit", [["-C", "/wt"]]],
  ["cd /wt && git -C sub commit", [["-C", "/wt", "-C", "sub"]]],
  ["cd /wt && git commit -m 'then cd back'; cd /main", [["-C", "/wt"]]],
  ["git -C /wt add . && git commit", [[]]],
  ["git -C /wt commit && git commit", [["-C", "/wt"], []]],
])("commitDirs finds where %p commits", (command, dirs) => {
  expect(commitDirs(command)).toEqual(dirs);
});

test.each([
  "cd $WT && git commit",
  'cd "$WT" && git commit',
  "cd - && git commit",
  "cd ~/wt && git commit",
  "cd /wt || git commit",
  "cd /wt & git commit",
  "(cd /wt && git add .) && git commit",
  "cd /wt && cd /main && git commit",
  "cd /wt && git add . && popd && git commit",
  "git -C $WT commit",
  "cd /wt && git -C $MAIN commit",
  "cd /wt && GIT_DIR=/main/.git git commit",
  "cd /wt && git --git-dir=/main/.git commit",
])("commitDirs falls back to the shell's directory for %p", (command) => {
  expect(commitDirs(command)).toEqual([[]]);
});
