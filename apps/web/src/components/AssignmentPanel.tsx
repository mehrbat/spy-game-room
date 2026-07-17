import type { PrivateAssignment } from '@spy-game-room/shared';

type AssignmentPanelProps = {
  assignment: PrivateAssignment;
  revealed: boolean;
  onRevealToggle: () => void;
};

export function AssignmentPanel({
  assignment,
  revealed,
  onRevealToggle,
}: AssignmentPanelProps) {
  return (
    <section className="card card--highlight" aria-live="polite">
      {assignment.role === 'SPY' ? (
        <>
          <p className="eyebrow">Private assignment</p>
          <h2>You are the spy</h2>
          <p>
            Listen carefully to the other clues and work out the secret word
            before everyone catches you.
          </p>
        </>
      ) : (
        <>
          <p className="eyebrow">Private assignment</p>
          <h2>You know the secret word</h2>
          <p>Hide your screen from other players before revealing the word.</p>
          <button
            className="button button--secondary"
            type="button"
            onClick={onRevealToggle}
          >
            {revealed ? 'Hide word' : 'Tap to reveal word'}
          </button>
          {revealed ? (
            <p className="secret-word">{assignment.secretWord}</p>
          ) : (
            <p className="secret-word secret-word--masked">••••••</p>
          )}
        </>
      )}
    </section>
  );
}
