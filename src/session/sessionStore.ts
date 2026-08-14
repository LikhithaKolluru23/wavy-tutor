import crypto from "node:crypto";
import type { Database } from "better-sqlite3";
import { getDb } from "../db/index.js";
import type { TutorResponse } from "../types.js";

export interface SessionRow {
  id: string;
  learner_id: string | null;
  locale: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  session_id: string;
  role: "learner" | "tutor";
  content: string;
  tutor_response_json: string | null;
  created_at: string;
}

function db(): Database {
  return getDb();
}

export function createSession(learnerId?: string, locale = "en"): SessionRow {
  const now = new Date().toISOString();
  const row: SessionRow = {
    id: crypto.randomUUID(),
    learner_id: learnerId ?? null,
    locale,
    created_at: now,
    updated_at: now,
  };
  db()
    .prepare(
      "INSERT INTO sessions (id, learner_id, locale, created_at, updated_at) VALUES (@id, @learner_id, @locale, @created_at, @updated_at)"
    )
    .run(row);
  return row;
}

export function getSession(sessionId: string): SessionRow | undefined {
  return db().prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as SessionRow | undefined;
}

export function touchSession(sessionId: string): void {
  db()
    .prepare("UPDATE sessions SET updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), sessionId);
}

export function listMessages(sessionId: string): MessageRow[] {
  return db()
    .prepare("SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC")
    .all(sessionId) as MessageRow[];
}

export function addLearnerMessage(sessionId: string, content: string): MessageRow {
  const row: MessageRow = {
    id: crypto.randomUUID(),
    session_id: sessionId,
    role: "learner",
    content,
    tutor_response_json: null,
    created_at: new Date().toISOString(),
  };
  db()
    .prepare(
      "INSERT INTO messages (id, session_id, role, content, tutor_response_json, created_at) VALUES (@id, @session_id, @role, @content, @tutor_response_json, @created_at)"
    )
    .run(row);
  touchSession(sessionId);
  return row;
}

export function addTutorMessage(sessionId: string, response: TutorResponse): MessageRow {
  const row: MessageRow = {
    id: crypto.randomUUID(),
    session_id: sessionId,
    role: "tutor",
    content: response.tutorMessage,
    tutor_response_json: JSON.stringify(response),
    created_at: new Date().toISOString(),
  };
  db()
    .prepare(
      "INSERT INTO messages (id, session_id, role, content, tutor_response_json, created_at) VALUES (@id, @session_id, @role, @content, @tutor_response_json, @created_at)"
    )
    .run(row);
  touchSession(sessionId);
  return row;
}
