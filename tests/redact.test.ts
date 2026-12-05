import { describe, expect, it } from 'vitest';
import { redactText } from '@/lib/engine/redact';

describe('redactText', () => {
  it('redacts phone numbers', () => {
    expect(redactText('Call +91 98765 43210 or 9876543210 now')).toBe('Call [PHONE] or [PHONE] now');
  });

  it('redacts UPI IDs', () => {
    expect(redactText('Send Rs 500 to fraud.user@ybl immediately')).toBe(
      'Send Rs 500 to [UPI] immediately',
    );
  });

  it('redacts email addresses', () => {
    expect(redactText('Reply to support@fake-bank.example')).toBe('Reply to [EMAIL]');
  });

  it('redacts Aadhaar numbers', () => {
    expect(redactText('Your Aadhaar 1234 5678 9012 is flagged')).toBe(
      'Your Aadhaar [AADHAAR] is flagged',
    );
  });

  it('redacts PAN numbers', () => {
    expect(redactText('PAN ABCDE1234F is suspended')).toBe('PAN [PAN] is suspended');
  });

  it('redacts card numbers', () => {
    expect(redactText('Card 4111 2222 3333 4444 blocked')).toBe('Card [CARD] blocked');
  });

  it('redacts bank account numbers', () => {
    expect(redactText('Account no: 12345678901234 is frozen')).toBe(
      'account [ACCOUNT] is frozen',
    );
  });

  it('redacts OTPs and PINs', () => {
    expect(redactText('Your OTP is 482910. Do not share.')).toBe(
      'Your OTP is [OTP]. Do not share.',
    );
  });

  it('strips URL query strings and fragments while keeping domain and path', () => {
    expect(redactText('Visit https://sbi-kyc.example/verify?token=secret&id=99#top')).toBe(
      'Visit https://sbi-kyc.example/verify',
    );
  });
});
