import { useCallback, useEffect, useRef, useState } from "react";
import { changedDraftDays, type DraftMarks } from "../_lib/publish-review";

interface Review {
  /** Names the drafts on the server; the publish goes through only while they match. */
  fingerprint: string;
  marks: DraftMarks;
}

/**
 * Holds what the publisher has in front of them while the publish popup is open.
 * The fingerprint is always read before the drafts shown, so an edit saved in
 * between can only stop the publish, never go out unseen.
 */
export function usePublishReview({
  open,
  paused,
  marks,
  readFingerprint,
  refreshDrafts,
  onError,
}: {
  open: boolean;
  /** While a publish is running, nothing is checked again. */
  paused: boolean;
  /** The drafts on screen. */
  marks: DraftMarks;
  readFingerprint: () => Promise<string>;
  /** Loads the drafts again and returns what the screen now holds. */
  refreshDrafts: () => Promise<DraftMarks>;
  onError: (error: unknown) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [firstSeen, setFirstSeen] = useState<DraftMarks | null>(null);
  const [refused, setRefused] = useState(false);
  const runRef = useRef(0);
  const actions = useRef({ readFingerprint, refreshDrafts, onError });
  actions.current = { readFingerprint, refreshDrafts, onError };

  const check = useCallback(async () => {
    const run = ++runRef.current;
    setReview(null);
    try {
      const fingerprint = await actions.current.readFingerprint();
      const shown = await actions.current.refreshDrafts();
      if (run !== runRef.current) return;
      setFirstSeen((current) => current ?? shown);
      setReview({ fingerprint, marks: shown });
    } catch (error) {
      if (run === runRef.current) actions.current.onError(error);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void check();
    return () => {
      runRef.current += 1;
      setReview(null);
      setFirstSeen(null);
      setRefused(false);
    };
  }, [open, check]);

  const outdated =
    open && !paused && review != null && changedDraftDays(review.marks, marks).length > 0;
  useEffect(() => {
    if (outdated) void check();
  }, [outdated, check]);

  /** After the server refused the publish, shows the drafts as they are now. */
  const reviewAgain = useCallback(() => {
    setRefused(true);
    return check();
  }, [check]);

  const changedDays = open && firstSeen ? changedDraftDays(firstSeen, marks) : [];
  return {
    /** Null until the summary on screen has been checked. */
    fingerprint: outdated ? null : (review?.fingerprint ?? null),
    /** Days that changed since the popup opened. */
    changedDays,
    changed: refused || changedDays.length > 0,
    reviewAgain,
  };
}
