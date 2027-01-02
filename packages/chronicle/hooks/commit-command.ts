export const COMMIT_COMMAND =
  /(^|[;&|({`]|\$\()\s*([A-Za-z_][A-Za-z0-9_]*=[^\s]*\s+)*git(\s+-[^\s]+(\s+[^-\s][^\s]*)?)*\s+commit([^A-Za-z0-9_-]|$)/m;

const PATH = String.raw`"[^"$\\\x60]+"|'[^']+'|[^\s;&|<>()$"'\\*?\[{~#\x60-][^\s;&|<>()$"'\\*?\[{\x60]*`;
const LEADING_CD = new RegExp(
  String.raw`^\s*cd\s+(${PATH})[^\S\n]*(?:&&|;|\n)`,
);
const DASH_C = new RegExp(String.raw`\s-C\s+(?:(${PATH})(?=\s)|\S+)`, "g");
const MOVES_ELSEWHERE =
  /(^|[\s;&|({"'`])(cd|pushd|popd)(\s|$)|GIT_DIR|GIT_WORK_TREE|--git-dir|--work-tree/;

const SHELL_DIRECTORY: string[] = [];

const unquote = (path: string) => path.replace(/^(["'])(.*)\1$/, "$2");

export function commitDirs(command: string): string[][] {
  const cd = command.match(LEADING_CD);
  const rest = command.slice(cd?.[0].length ?? 0);
  const commits = [...rest.matchAll(new RegExp(COMMIT_COMMAND, "gm"))];
  const last = commits.at(-1);
  const upToLast = last && rest.slice(0, last.index + last[0].length);
  if (!upToLast || MOVES_ELSEWHERE.test(upToLast)) return [SHELL_DIRECTORY];

  const start = cd ? ["-C", unquote(cd[1]!)] : SHELL_DIRECTORY;
  return commits.map(([git]) => {
    const dirs = [...start];
    for (const [, path] of git.matchAll(DASH_C)) {
      if (path === undefined) return SHELL_DIRECTORY;
      dirs.push("-C", unquote(path));
    }
    return dirs;
  });
}
