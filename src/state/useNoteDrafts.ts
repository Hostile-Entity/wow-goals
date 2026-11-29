import { useCallback, useEffect, useState } from "react";

const INBOX = "";
const TOPICS_KEY = "wowgoals-topic-note-drafts";

function savedDrafts(): Record<string, string> {
  try {
    const topics = JSON.parse(sessionStorage.getItem(TOPICS_KEY) ?? "{}");
    return { ...topics, [INBOX]: sessionStorage.getItem("wowgoals-note-draft") ?? "" };
  } catch {
    return {};
  }
}

/** The Inbox and each topic page keep their own unsent note. */
export function useNoteDrafts(topicId = INBOX) {
  const [drafts, setDrafts] = useState(savedDrafts);
  useEffect(() => {
    try {
      const { [INBOX]: inbox = "", ...topics } = drafts;
      sessionStorage.setItem("wowgoals-note-draft", inbox);
      sessionStorage.setItem(TOPICS_KEY, JSON.stringify(topics));
    } catch {
      /* Do not block capture when session storage is unavailable. */
    }
  }, [drafts]);
  const setDraft = useCallback((text: string, id = INBOX) => {
    setDrafts((current) => {
      const next = { ...current, [id]: text };
      if (!text) delete next[id];
      return next;
    });
  }, []);
  return {
    noteInput: drafts[topicId] ?? "",
    setNoteInput: useCallback((text: string) => setDraft(text, topicId), [setDraft, topicId]),
    clearNoteDrafts: useCallback(() => setDrafts({}), []),
  };
}
