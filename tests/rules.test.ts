import { describe, expect, it } from 'vitest';
import { analyseLocal } from '@/lib/engine/analyse';

describe('rules engine - scam fixtures', () => {
  it('1. detects digital arrest with authority impersonation + legal threat + video call', () => {
    const res = analyseLocal(
      'This is Inspector Sharma from Mumbai Police Cyber Crime Branch. An arrest warrant is issued in your name for money laundering. Join a WhatsApp video call immediately and do not tell anyone.',
    );
    expect(res.analysis.level).toBe('high');
    expect(res.analysis.playbook).toBe('digital_arrest');
  });

  it('2. detects courier parcel escalation', () => {
    const res = analyseLocal(
      'FedEx Alert: Your parcel has illegal items and drugs found at Customs. Stay on the call to speak with CBI officer or arrest warrant will be issued.',
    );
    expect(res.analysis.level).toBe('high');
    expect(res.analysis.playbook).toBe('courier_parcel');
  });

  it('3. detects KYC bank block with suspicious link and credential request', () => {
    const res = analyseLocal(
      'Dear customer, your SBI account will be blocked today. Update KYC at https://sbi-kyc-update.example/login and enter your OTP and PIN.',
    );
    expect(res.analysis.level).toBe('high');
    expect(res.analysis.playbook).toBe('kyc_bank');
  });

  it('4. detects remote access app scam', () => {
    const res = analyseLocal(
      'To receive refund, install AnyDesk and share the 9-digit code immediately.',
    );
    expect(res.analysis.score).toBeGreaterThanOrEqual(30);
    expect(res.analysis.signals.some((s) => s.id === 'remote_access_app')).toBe(true);
  });

  it('5. detects APK download scam', () => {
    const res = analyseLocal(
      'Your SIM will be blocked within 2 hours. Download this app customer-care.apk to verify.',
    );
    expect(res.analysis.level).toBe('high');
    expect(res.analysis.signals.some((s) => s.id === 'apk_download')).toBe(true);
  });

  it('6. detects job task scam with upfront fee', () => {
    const res = analyseLocal(
      'Part-time job work from home: like videos and earn Rs 5000 daily. Pay a registration fee of Rs 1500 to unlock earnings.',
    );
    expect(res.analysis.level).toBe('caution');
    expect(res.analysis.playbook).toBe('job_task');
  });

  it('7. detects investment scam with unrealistic returns and fee', () => {
    const res = analyseLocal(
      'Join our VIP trading group for guaranteed profit and 100% profit risk-free returns. Pay a verification fee before withdrawal.',
    );
    expect(res.analysis.level).toBe('caution');
    expect(res.analysis.playbook).toBe('investment');
  });

  it('8. detects shortener link + account block threat', () => {
    const res = analyseLocal(
      'PAN card suspended! Act now within 30 minutes at https://bit.ly/fake-pan-kyc',
    );
    expect(res.analysis.level).toBe('high');
    expect(res.analysis.signals.some((s) => s.id === 'suspicious_link')).toBe(true);
  });

  it('9. never emits suspicious_link or says "tap links" when no URL or domain is present', () => {
    const res = analyseLocal(
      'Dear customer, your SBI account will be blocked today. Share your OTP and PIN immediately.',
    );
    expect(res.entities.domains).toHaveLength(0);
    expect(res.analysis.signals.some((s) => s.id === 'suspicious_link')).toBe(false);
    expect(res.analysis.action.toLowerCase()).not.toContain('tap any link');
    expect(res.analysis.action.toLowerCase()).not.toContain('tap links');
  });
});

describe('rules engine - legitimate fixtures stay below 30', () => {
  it('1. bank OTP notice with "do not share"', () => {
    const res = analyseLocal(
      '482910 is your OTP for transaction at Amazon. Do not share this OTP or PIN with anyone, even bank staff.',
    );
    expect(res.analysis.score).toBeLessThan(30);
    expect(res.analysis.level).toBe('no_known_signs');
  });

  it('2. salary credit alert', () => {
    const res = analyseLocal(
      'Your A/c XX4321 is credited with INR 65,000.00 on 05-Dec-2026 towards Salary. Available balance INR 1,12,400.00.',
    );
    expect(res.analysis.score).toBeLessThan(30);
    expect(res.analysis.level).toBe('no_known_signs');
  });

  it('3. delivery update from official domain', () => {
    const res = analyseLocal(
      'Your Amazon order #402-119283 is out for delivery today. Track at https://amazon.in/orders',
    );
    expect(res.analysis.score).toBeLessThan(30);
    expect(res.analysis.level).toBe('no_known_signs');
  });

  it('4. college placement mail', () => {
    const res = analyseLocal(
      'Hi students, the campus placement orientation for final year BTech is scheduled tomorrow at 10 AM in Auditorium B.',
    );
    expect(res.analysis.score).toBeLessThan(30);
    expect(res.analysis.level).toBe('no_known_signs');
  });

  it('5. message from a friend', () => {
    const res = analyseLocal(
      'Hey! Are we still meeting at Indiranagar metro station at 6 PM? Let me know when you leave.',
    );
    expect(res.analysis.score).toBeLessThan(30);
    expect(res.analysis.level).toBe('no_known_signs');
  });
});
