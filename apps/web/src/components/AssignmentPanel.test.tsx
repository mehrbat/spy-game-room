// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react';
import { AssignmentPanel } from './AssignmentPanel.js';

describe('AssignmentPanel', () => {
  it('keeps the civilian secret word hidden until requested', () => {
    const toggle = vi.fn();
    render(
      <AssignmentPanel
        assignment={{
          roundId: 'round-1',
          role: 'CIVILIAN',
          secretWord: 'Aurora',
          assignmentReady: true,
        }}
        revealed={false}
        onRevealToggle={toggle}
      />,
    );

    expect(screen.getByText('••••••')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tap to reveal word' }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});
