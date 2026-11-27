'use strict';

const os = require('os');
const path = require('path');

/**
 * The hook and the window are separate processes and need not share a home
 * directory — under WSL, a devcontainer, or a snap/flatpak Electron, they
 * resolve different ones and the window silently stays empty forever. The
 * override is the escape hatch for those setups.
 */
const DATA_DIR =
  process.env.CLAUDE_AGENT_UI_DIR || path.join(os.homedir(), '.claude-agent-ui');

/**
 * One file per live subagent, created on SubagentStart and unlinked on
 * SubagentStop. There is deliberately no shared mutable file: create and unlink
 * are atomic directory operations on every platform, so concurrent subagents
 * cannot corrupt each other's state, and nothing ever needs compacting.
 */
const LIVE_DIR = path.join(DATA_DIR, 'live');

/**
 * One file per live Claude Code session (the chat window itself), keyed by
 * session_id. Unlike the subagent files, this one is mutable: the session's
 * hooks fire in sequence over its lifetime and each rewrites the record with the
 * latest state. That is safe because a single session drives its own hooks
 * serially — the concurrency the per-file scheme guards against is between
 * different agents, and those land in different files.
 */
const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');

/**
 * Raw capture of the event stream, for turning a real session into a replayable
 * demo. Its *existence* is the switch: the hook appends to it when it is there
 * and does nothing when it is not, so a capture starts and stops without
 * restarting Claude Code or touching settings.json. Lives beside the live state
 * rather than in the repo because a capture of real work carries real cwds,
 * real file names and real prompt text.
 */
const RECORDING_FILE = path.join(DATA_DIR, 'recording.jsonl');

/** Sealed captures, once descriptions have been resolved into them. */
const RECORDINGS_DIR = path.join(DATA_DIR, 'recordings');

/**
 * Ids reach path.join from a hook payload and from file contents. path.join
 * normalizes "..", so an id may not contain a separator — and on Windows that
 * means backslash as well as forward slash, which makes the traversal surface
 * larger there than a POSIX-only check would catch. Real ids are hex or UUIDs.
 */
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const safe = (id) => typeof id === 'string' && SAFE_ID.test(id);

const liveFileFor = (agentId) =>
  safe(agentId) ? path.join(LIVE_DIR, `${agentId}.json`) : null;

const sessionFileFor = (sessionId) =>
  safe(sessionId) ? path.join(SESSIONS_DIR, `${sessionId}.json`) : null;

/**
 * Claude Code keeps a subagent's files in a directory named after the session,
 * sitting beside the session transcript — so the directory is the transcript's
 * own name without its extension. Deriving it from `transcript_path` this way
 * avoids reimplementing the undocumented cwd-sanitizing scheme (which turns
 * C:\Users\me\dev\proj into c--Users-me-dev-proj).
 */
function subagentDir(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;

  // A record written on Windows and read on POSIX (or vice versa) would be
  // re-parsed by the wrong path module: dirname() of a Windows path is "." on
  // POSIX, which yields a relative path that then resolves against whatever cwd
  // this process happens to have. Refuse rather than silently stat the wrong file.
  if (!path.isAbsolute(transcriptPath)) return null;

  const dir = path.dirname(transcriptPath);
  const session = path.basename(transcriptPath, path.extname(transcriptPath));
  if (!session) return null;

  return path.join(dir, session, 'subagents');
}

/**
 * The folder a session was launched in, given any directory it has since been
 * in. A hook's `cwd` is the shell's current directory, so it follows every `cd`
 * the Bash tool runs; opening that would land in a subfolder, where the editor
 * cannot find the session again.
 *
 * Claude Code files the transcript under a directory named for the launch
 * folder with every non-alphanumeric character turned into '-'
 * (/Users/me/proj → -Users-me-proj, C:\Users\me\proj → c--Users-me-proj). So
 * walk up from `dir` to the ancestor whose name encodes to that. This only ever
 * moves up, and anything that does not match — a scheme change, a name long
 * enough to be truncated and hashed — leaves `dir` as it was.
 */
function launchDirOf(dir, transcriptPath) {
  if (typeof dir !== 'string' || !dir) return dir || null;
  if (typeof transcriptPath !== 'string' || !transcriptPath) return dir;

  const parts = transcriptPath.split(/[\\/]/).filter(Boolean);
  const want = parts.length >= 2 ? parts[parts.length - 2].toLowerCase() : null;
  if (!want) return dir;

  const encode = (p) => p.replace(/[^A-Za-z0-9]/g, '-').toLowerCase();
  let candidate = dir.replace(/[\\/]+$/, '');
  while (candidate) {
    if (encode(candidate) === want) return candidate;
    const cut = Math.max(candidate.lastIndexOf('/'), candidate.lastIndexOf('\\'));
    if (cut <= 0) break;
    candidate = candidate.slice(0, cut);
  }
  return dir;
}

/** Holds the agent's description — it is not in the hook payload. */
function metaPathFor(transcriptPath, agentId) {
  const dir = subagentDir(transcriptPath);
  return dir && safe(agentId) ? path.join(dir, `agent-${agentId}.meta.json`) : null;
}

/** Grows while the agent works, so its mtime is a real liveness signal. */
function transcriptPathFor(transcriptPath, agentId) {
  const dir = subagentDir(transcriptPath);
  return dir && safe(agentId) ? path.join(dir, `agent-${agentId}.jsonl`) : null;
}

module.exports = {
  DATA_DIR,
  LIVE_DIR,
  SESSIONS_DIR,
  RECORDING_FILE,
  RECORDINGS_DIR,
  liveFileFor,
  sessionFileFor,
  subagentDir,
  metaPathFor,
  transcriptPathFor,
  launchDirOf,
};
