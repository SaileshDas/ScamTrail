import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ScamTrailApp from '@/components/ScamTrailApp';

describe('ScamTrailApp UI', () => {
  it('announces result, shows route and marked-up message, and collapses input', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ai: null, reason: 'error' }),
      }),
    );

    render(<ScamTrailApp />);

    const textarea = screen.getByLabelText(/paste the message or link here/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Mumbai Police Cyber Crime Branch: arrest warrant issued. Join a WhatsApp video call and do not tell anyone.',
      },
    });

    const button = screen.getByRole('button', { name: /check this message/i });
    fireEvent.click(button);

    await waitFor(() => {
      const liveRegion = screen.getByLabelText(/analysis result/i);
      expect(liveRegion).toHaveAttribute('aria-live', 'polite');
      expect(screen.getByRole('heading', { name: /high risk/i })).toBeInTheDocument();
      expect(screen.getByText(/do this now/i)).toBeInTheDocument();
      expect(screen.getByText(/already paid or shared an otp/i)).toBeInTheDocument();
      expect(screen.getByText(/you are here:/i)).toBeInTheDocument();
      expect(screen.getByText(/what gave it away/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /check another message/i })).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
